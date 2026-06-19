import type { JobStatus } from "@prisma/client";

export interface PipelineResult {
  flagged: boolean;
  flaggedCategory: string | null;
  caption: string | null;
  labels: string[] | null;
}

export class RetryableError extends Error {}
export class NonRetryableError extends Error {}

export const MAX_ATTEMPTS = 3;

export interface JobMessage {
  jobId: string;
  attempt: number;
}

export const QUEUE_NAMES = {
  exchange: "jobs.exchange",
  main: "jobs.queue",
  dlq: "jobs.dlq",
  retryPrefix: "jobs.retry.",
  eventsExchange: "jobs.events.exchange",
};

export interface JobEventMessage {
  jobId: string;
  userId: string;
  status: JobStatus;
  flagged?: boolean;
  flaggedCategory?: string | null;
}
