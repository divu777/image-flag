import amqp, { ConsumeMessage } from "amqplib";
import { QUEUE_NAMES, JobEventMessage, retryWithBackoff } from "@media-pipeline/shared";
import { broadcastToUser } from "./sse";

export async function startEventConsumer(amqpUrl: string): Promise<void> {
  const connection = await retryWithBackoff(() => amqp.connect(amqpUrl));
  const channel = await connection.createChannel();
  await channel.assertExchange(QUEUE_NAMES.eventsExchange, "fanout", { durable: false });

  // Exclusive, non-durable queue per API instance: SSE state is in-memory and
  // per-process anyway, so each replica only needs events while it's alive.
  const { queue } = await channel.assertQueue("", { exclusive: true, autoDelete: true });
  await channel.bindQueue(queue, QUEUE_NAMES.eventsExchange, "");

  await channel.consume(queue, (msg: ConsumeMessage | null) => {
    if (!msg) return;
    const event: JobEventMessage = JSON.parse(msg.content.toString());
    broadcastToUser(event.userId, {
      type: "job_update",
      jobId: event.jobId,
      status: event.status,
      flagged: event.flagged,
      flaggedCategory: event.flaggedCategory,
    });
    channel.ack(msg);
  });
}
