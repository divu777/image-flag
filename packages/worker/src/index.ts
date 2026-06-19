import { ImageAnnotatorClient } from "@google-cloud/vision";
import { Storage } from "@google-cloud/storage";
import { ConsumeMessage } from "amqplib";
import { JobMessage, MAX_ATTEMPTS, QUEUE_NAMES } from "@media-pipeline/shared";
import { connectAmqp, setupTopology, publishRetry, publishToDlq, publishJobEvent, publishRecoveredJob } from "./amqp";
import { createDb } from "./db";
import { runPipeline } from "./pipeline/runPipeline";
import { makeCheckSafety } from "./pipeline/safety";
import { makeDetectLabels } from "./pipeline/labels";
import { makeCaption } from "./pipeline/caption";
import { handleJobMessage } from "./consumer";

// Jobs idle in pending/processing longer than this have lost their queue
// message (publish failure, dead-letter misroute, broker restarted with no
// persisted volume, worker crashed mid-message, ...) and need to be
// requeued explicitly on startup — nothing else will ever retry them.
const STALE_JOB_THRESHOLD_MS = 2 * 60 * 1000;

async function main() {
  const databaseUrl = requireEnv("DATABASE_URL");
  const amqpUrl = requireEnv("AMQP_URL");
  const gcsBucket = requireEnv("GCS_BUCKET");
  const hfApiToken = requireEnv("HUGGINGFACE_API_TOKEN");

  const db = createDb(databaseUrl);
  const connection = await connectAmqp(amqpUrl);
  const channel = await setupTopology(connection);
  await channel.prefetch(1);

  const visionClient = new ImageAnnotatorClient();
  const storage = new Storage();
  const bucket = storage.bucket(gcsBucket);

  const downloadImageBytes = async (objectPath: string): Promise<Buffer> => {
    const [bytes] = await bucket.file(objectPath).download();
    return bytes;
  };

  const clients = {
    checkSafety: makeCheckSafety(visionClient, gcsBucket),
    detectLabels: makeDetectLabels(visionClient, gcsBucket),
    caption: makeCaption(hfApiToken, downloadImageBytes),
  };

  const emitEvent = async (jobId: string, status: string, extra?: { flagged?: boolean; flaggedCategory?: string | null }) => {
    const userId = await db.getUserId(jobId);
    publishJobEvent(channel, { jobId, userId, status: status as any, ...extra });
  };

  const staleJobs = await db.findStaleActiveJobs(STALE_JOB_THRESHOLD_MS);
  for (const job of staleJobs) {
    if (job.attemptCount >= MAX_ATTEMPTS) {
      console.error(`Job ${job.id} abandoned: exceeded retry attempts and lost its queue message`);
      await db.markFailed(job.id, "Image processing failed. Please try again.");
      await emitEvent(job.id, "failed");
    } else {
      publishRecoveredJob(channel, job.id, job.attemptCount);
    }
  }
  if (staleJobs.length > 0) {
    console.log(`Requeued ${staleJobs.length} stale job(s) found stuck in pending/processing on startup`);
  }

  await channel.consume(QUEUE_NAMES.main, async (msg: ConsumeMessage | null) => {
    if (!msg) return;
    const message: JobMessage = JSON.parse(msg.content.toString());

    try {
      await handleJobMessage(message, {
        runPipeline: (objectPath) => runPipeline(objectPath, clients),
        saveResult: async (jobId, result) => {
          await db.saveResult(jobId, result);
          await emitEvent(jobId, "succeeded", { flagged: result.flagged, flaggedCategory: result.flaggedCategory });
        },
        markProcessing: async (jobId) => {
          await db.markProcessing(jobId);
          await emitEvent(jobId, "processing");
        },
        markFailed: async (jobId, errorMessage) => {
          await db.markFailed(jobId, errorMessage);
          await emitEvent(jobId, "failed");
        },
        incrementAttempt: db.incrementAttempt,
        publishRetry: (jobId, nextAttempt) => publishRetry(channel, jobId, nextAttempt),
        publishToDlq: (jobId) => publishToDlq(channel, jobId),
        getObjectPath: db.getObjectPath,
      });
      channel.ack(msg);
    } catch (err) {
      // Don't requeue here (it would just spin forever on the same poison
      // message and starve the rest of the queue under prefetch(1)) — drop
      // it from the queue and let the next startup's stale-job sweep above
      // pick the job back up from its DB state.
      console.error("Unhandled error processing job message:", err);
      channel.nack(msg, false, false);
    }
  });

  console.log("Worker consuming jobs.queue");
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

main().catch((err) => {
  console.error("Worker fatal error:", err);
  process.exit(1);
});
