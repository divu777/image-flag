import amqp, { ChannelModel, Channel } from "amqplib";
import { QUEUE_NAMES, retryWithBackoff } from "@media-pipeline/shared";

export interface JobPublisher {
  publishFreshJob(jobId: string): Promise<void>;
}

export async function createAmqpPublisher(amqpUrl: string): Promise<{ publisher: JobPublisher; connection: ChannelModel }> {
  // RabbitMQ's healthcheck can report "healthy" slightly before the AMQP
  // listener is fully bound, so retry the initial connection rather than
  // crashing the container on a one-shot ECONNREFUSED.
  const connection = await retryWithBackoff(() => amqp.connect(amqpUrl));
  const channel: Channel = await connection.createChannel();
  await channel.assertExchange(QUEUE_NAMES.exchange, "direct", { durable: true });
  await channel.assertQueue(QUEUE_NAMES.main, { durable: true });
  await channel.bindQueue(QUEUE_NAMES.main, QUEUE_NAMES.exchange, "");

  const publisher: JobPublisher = {
    async publishFreshJob(jobId: string) {
      channel.publish(QUEUE_NAMES.exchange, "", Buffer.from(JSON.stringify({ jobId, attempt: 0 })), {
        persistent: true,
      });
    },
  };

  return { publisher, connection };
}
