import amqp from "amqplib";
import { execFile } from "node:child_process";
import { QUEUE_NAMES, retryWithBackoff } from "@media-pipeline/shared";
import { decideWorkerCount, DEFAULT_POLICY } from "./scalingPolicy";

const POLL_INTERVAL_MS = 10_000;
const COOLDOWN_MS = 30_000;
const COMPOSE_PROJECT = process.env.COMPOSE_PROJECT_NAME ?? "media-pipeline";
const COMPOSE_FILE = process.env.COMPOSE_FILE ?? "/app/docker-compose.yml";

let currentWorkers = DEFAULT_POLICY.minWorkers;
let lastScaledAt = 0;

function scaleWorkers(count: number): void {
  execFile(
    "docker",
    [
      "compose",
      "-f",
      COMPOSE_FILE,
      "-p",
      COMPOSE_PROJECT,
      "up",
      "-d",
      "--no-deps",
      "--scale",
      `worker=${count}`,
      "worker",
    ],
    (err, stdout, stderr) => {
      if (err) {
        console.error("Failed to scale workers:", stderr || err.message);
        return;
      }
      console.log(`Scaled workers to ${count}`);
    }
  );
}

async function main() {
  const amqpUrl = process.env.AMQP_URL;
  if (!amqpUrl) throw new Error("Missing AMQP_URL");

  const connection = await retryWithBackoff(() => amqp.connect(amqpUrl));
  const channel = await connection.createChannel();

  setInterval(async () => {
    try {
      const { messageCount } = await channel.checkQueue(QUEUE_NAMES.main);
      const desired = decideWorkerCount(messageCount);
      const cooldownElapsed = Date.now() - lastScaledAt > COOLDOWN_MS;

      if (desired !== currentWorkers && cooldownElapsed) {
        currentWorkers = desired;
        lastScaledAt = Date.now();
        scaleWorkers(desired);
      }
    } catch (err) {
      console.error("Autoscaler poll failed:", err);
    }
  }, POLL_INTERVAL_MS);

  console.log("Autoscaler watching jobs.queue depth");
}

main().catch((err) => {
  console.error("Autoscaler fatal error:", err);
  process.exit(1);
});
