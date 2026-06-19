import amqp, { Channel, ChannelModel } from "amqplib";
import { QUEUE_NAMES, JobEventMessage, retryWithBackoff } from "@media-pipeline/shared";
import { computeBackoffMs } from "./retry/backoff";

export async function setupTopology(connection: ChannelModel): Promise<Channel> {
  const channel = await connection.createChannel();

  await channel.assertExchange(QUEUE_NAMES.exchange, "direct", { durable: true });
  await channel.assertExchange(QUEUE_NAMES.eventsExchange, "fanout", { durable: false });
  await channel.assertQueue(QUEUE_NAMES.main, { durable: true });
  await channel.bindQueue(QUEUE_NAMES.main, QUEUE_NAMES.exchange, "");

  await channel.assertQueue(QUEUE_NAMES.dlq, { durable: true });

  // Single retry-staging queue with no queue-level TTL. Each retried message carries
  // its own per-message "expiration" (computed with jitter at publish time), so the
  // backoff delay varies per retry rather than being fixed at queue-creation time.
  // Once a message's expiration elapses, RabbitMQ dead-letters it back to the main
  // exchange, which re-delivers it to a worker without a separate scheduler process.
  await channel.assertQueue(QUEUE_NAMES.retryPrefix + "staging", {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": QUEUE_NAMES.exchange,
      // sendToQueue publishes via the default exchange, so the routing key
      // RabbitMQ records on the message is the queue name itself
      // ("jobs.retry.staging"). Without this override, dead-lettering would
      // reuse that routing key, which matches no binding on jobs.exchange
      // (jobs.queue is bound with "") — RabbitMQ would silently drop the
      // message instead of redelivering it.
      "x-dead-letter-routing-key": "",
    },
  });

  return channel;
}

export async function publishRetry(channel: Channel, jobId: string, nextAttempt: number): Promise<void> {
  const retryQueue = QUEUE_NAMES.retryPrefix + "staging";
  const delayMs = computeBackoffMs(nextAttempt);
  channel.sendToQueue(retryQueue, Buffer.from(JSON.stringify({ jobId, attempt: nextAttempt })), {
    persistent: true,
    expiration: String(delayMs),
  });
}

export async function publishToDlq(channel: Channel, jobId: string): Promise<void> {
  channel.sendToQueue(QUEUE_NAMES.dlq, Buffer.from(JSON.stringify({ jobId })), { persistent: true });
}

export async function publishFreshJob(channel: Channel, jobId: string): Promise<void> {
  channel.publish(QUEUE_NAMES.exchange, "", Buffer.from(JSON.stringify({ jobId, attempt: 0 })), {
    persistent: true,
  });
}

// Re-injects a job whose queue message was lost, resuming at its current
// attempt count rather than restarting the retry budget from zero.
export function publishRecoveredJob(channel: Channel, jobId: string, attempt: number): void {
  channel.publish(QUEUE_NAMES.exchange, "", Buffer.from(JSON.stringify({ jobId, attempt })), {
    persistent: true,
  });
}

export function publishJobEvent(channel: Channel, event: JobEventMessage): void {
  channel.publish(QUEUE_NAMES.eventsExchange, "", Buffer.from(JSON.stringify(event)));
}

export async function connectAmqp(url: string): Promise<ChannelModel> {
  // RabbitMQ's healthcheck can report "healthy" slightly before the AMQP
  // listener is fully bound, so retry the initial connection rather than
  // crashing the container on a one-shot ECONNREFUSED.
  return retryWithBackoff(() => amqp.connect(url));
}
