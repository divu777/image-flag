import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { Db } from "./db";
import { ObjectStorage } from "./storage";
import { JobPublisher } from "./amqp";
import { createAuthRouter } from "./auth/routes";
import { createJobsRouter } from "./jobs/routes";
import { requireAuth } from "./auth/middleware";
import { errorHandler } from "./middleware/errorHandler";

export interface AppDeps {
  db: Db;
  storage: ObjectStorage;
  publisher: JobPublisher;
  jwtSecret: string;
  uploadRateLimiter: any;
  corsOrigin?: string;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.use(cors({ origin: deps.corsOrigin ?? true, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get("/healthz", (_req, res) => res.json({ ok: true }));

  app.use("/api/auth", createAuthRouter(deps.db, deps.jwtSecret));
  app.use(
    "/api/jobs",
    requireAuth(deps.jwtSecret),
    createJobsRouter(deps.db, deps.storage, deps.publisher, deps.uploadRateLimiter)
  );

  app.use(errorHandler);

  return app;
}
