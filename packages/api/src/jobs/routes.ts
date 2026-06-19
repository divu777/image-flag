import { Router, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { Db } from "../db";
import { AuthedRequest } from "../auth/middleware";
import { uploadMiddleware } from "../middleware/upload";
import { asyncHandler } from "../middleware/asyncHandler";
import { ObjectStorage } from "../storage";
import { JobPublisher } from "../amqp";
import { registerSseConnection, unregisterSseConnection } from "../sse";

const PAGE_SIZE = 30;

export function createJobsRouter(db: Db, storage: ObjectStorage, publisher: JobPublisher, uploadRateLimiter: any) {
  const router = Router();

  router.post("/", uploadRateLimiter, uploadMiddleware, asyncHandler(async (req: AuthedRequest, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No image file provided (field name: image)" });
    }

    const objectPath = `${req.userId}/${uuidv4()}-${req.file.originalname}`;
    await storage.upload(objectPath, req.file.buffer, req.file.mimetype);

    const job = await db.createJob({
      userId: req.userId!,
      gcsObjectPath: objectPath,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    await publisher.publishFreshJob(job.id);

    return res.status(201).json({ jobId: job.id, status: job.status });
  }));

  router.get("/", asyncHandler(async (req: AuthedRequest, res) => {
    const statusParam = typeof req.query.status === "string" ? req.query.status : undefined;
    // The "Processing" tab represents jobs that haven't reached a terminal
    // state yet, which includes freshly created jobs still sitting at
    // "pending" before a worker picks them up — not just "processing".
    const status = statusParam === "processing" ? (["pending", "processing"] as any) : (statusParam as any);
    const flaggedOnly = req.query.flagged === "true";
    const cursorParam = typeof req.query.cursor === "string" ? req.query.cursor : undefined;

    const cursor = cursorParam ? decodeCursor(cursorParam) : undefined;

    const rows = await db.listJobs({
      userId: req.userId!,
      status,
      flaggedOnly,
      cursor,
      limit: PAGE_SIZE,
    });

    const items = rows.map(toJobSummary);
    const last = rows[rows.length - 1];
    const nextCursor = rows.length === PAGE_SIZE && last ? encodeCursor(last.job.createdAt, last.job.id) : null;

    return res.json({ items, nextCursor });
  }));

  router.get("/stream", (req: AuthedRequest, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    registerSseConnection(req.userId!, res);

    req.on("close", () => {
      unregisterSseConnection(req.userId!, res);
    });
  });

  router.get("/:id", asyncHandler(async (req: AuthedRequest, res) => {
    const row = await db.getJobById(req.params.id, req.userId!);
    if (!row) {
      return res.status(404).json({ error: "Job not found" });
    }

    const imageUrl = await storage.getSignedUrl(row.job.gcsObjectPath);

    return res.json({
      ...toJobSummary(row),
      imageUrl,
      errorMessage: row.job.errorMessage,
    });
  }));

  router.post("/:id/retry", asyncHandler(async (req: AuthedRequest, res) => {
    const row = await db.getJobById(req.params.id, req.userId!);
    if (!row) {
      return res.status(404).json({ error: "Job not found" });
    }
    if (row.job.status !== "failed") {
      return res.status(400).json({ error: "Only failed jobs can be retried" });
    }

    await db.resetJobForRetry(row.job.id);
    await publisher.publishFreshJob(row.job.id);

    return res.status(202).json({ jobId: row.job.id, status: "pending" });
  }));

  router.delete("/:id", asyncHandler(async (req: AuthedRequest, res) => {
    const row = await db.getJobById(req.params.id, req.userId!);
    if (!row) {
      return res.status(404).json({ error: "Job not found" });
    }

    await db.deleteJob(row.job.id);
    await storage.delete(row.job.gcsObjectPath);

    return res.status(204).send();
  }));

  return router;
}

function toJobSummary(row: { job: any; result: any }) {
  return {
    jobId: row.job.id,
    status: row.job.status,
    createdAt: row.job.createdAt,
    originalFilename: row.job.originalFilename,
    caption: row.result?.caption ?? null,
    labels: row.result?.labels ?? null,
    flagged: row.result?.flagged ?? false,
    flaggedCategory: row.result?.flaggedCategory ?? null,
  };
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id })).toString("base64");
}

function decodeCursor(raw: string): { createdAt: Date; id: string } {
  const parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf-8"));
  return { createdAt: new Date(parsed.createdAt), id: parsed.id };
}
