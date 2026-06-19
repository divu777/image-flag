import { JobMessage, MAX_ATTEMPTS, PipelineResult, RetryableError, NonRetryableError } from "@media-pipeline/shared";

export interface ConsumerDeps {
  runPipeline: (objectPath: string) => Promise<PipelineResult>;
  saveResult: (jobId: string, result: PipelineResult) => Promise<void>;
  markProcessing: (jobId: string) => Promise<void>;
  markFailed: (jobId: string, errorMessage: string) => Promise<void>;
  incrementAttempt: (jobId: string) => Promise<void>;
  publishRetry: (jobId: string, nextAttempt: number) => Promise<void>;
  publishToDlq: (jobId: string) => Promise<void>;
  getObjectPath: (jobId: string) => Promise<string>;
}

export async function handleJobMessage(message: JobMessage, deps: ConsumerDeps): Promise<void> {
  await deps.markProcessing(message.jobId);

  try {
    const objectPath = await deps.getObjectPath(message.jobId);
    const result = await deps.runPipeline(objectPath);
    await deps.saveResult(message.jobId, result);
  } catch (err) {
    // Full detail (stack, hostnames, upstream status codes, etc.) is internal
    // diagnostic info — log it for ops, but never store/show it to end users.
    console.error(`Job ${message.jobId} processing error:`, err);
    const userFacingMessage = "Image processing failed. Please try again.";

    if (err instanceof NonRetryableError) {
      await deps.markFailed(message.jobId, userFacingMessage);
      return;
    }

    // Treat unknown errors the same as RetryableError (runPipeline already
    // normalizes stage failures, but be defensive for errors thrown outside it).
    const nextAttempt = message.attempt + 1;
    if (nextAttempt >= MAX_ATTEMPTS) {
      await deps.publishToDlq(message.jobId);
      await deps.markFailed(message.jobId, userFacingMessage);
      return;
    }

    await deps.incrementAttempt(message.jobId);
    await deps.publishRetry(message.jobId, nextAttempt);
  }
}
