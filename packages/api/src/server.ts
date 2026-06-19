import Redis from "ioredis";
import { createApp } from "./app";
import { createDb } from "./db";
import { createGcsStorage } from "./storage";
import { createAmqpPublisher } from "./amqp";
import { createUploadRateLimiter } from "./middleware/rateLimit";
import { startEventConsumer } from "./eventConsumer";

async function main() {
  const databaseUrl = requireEnv("DATABASE_URL");
  const amqpUrl = requireEnv("AMQP_URL");
  const redisUrl = requireEnv("REDIS_URL");
  const gcsBucket = requireEnv("GCS_BUCKET");
  const jwtSecret = requireEnv("JWT_SECRET");
  const port = Number(process.env.PORT ?? 3000);

  const db = createDb(databaseUrl);
  const storage = await createGcsStorage(gcsBucket, process.env.GCS_SIGNER_SERVICE_ACCOUNT);
  const { publisher } = await createAmqpPublisher(amqpUrl);
  const redisClient = new Redis(redisUrl);
  const uploadRateLimiter = createUploadRateLimiter(redisClient);

  await startEventConsumer(amqpUrl);

  const app = createApp({
    db,
    storage,
    publisher,
    jwtSecret,
    uploadRateLimiter,
    corsOrigin: process.env.CORS_ORIGIN,
  });

  app.listen(port, () => console.log(`API listening on :${port}`));
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

main().catch((err) => {
  console.error("API fatal error:", err);
  process.exit(1);
});
