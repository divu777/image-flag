import { Response } from "express";

type JobEvent = {
  type: "job_update";
  jobId: string;
  status: string;
  flagged?: boolean;
  flaggedCategory?: string | null;
};

const connectionsByUser = new Map<string, Set<Response>>();

export function registerSseConnection(userId: string, res: Response): void {
  if (!connectionsByUser.has(userId)) {
    connectionsByUser.set(userId, new Set());
  }
  connectionsByUser.get(userId)!.add(res);
}

export function unregisterSseConnection(userId: string, res: Response): void {
  connectionsByUser.get(userId)?.delete(res);
}

export function broadcastToUser(userId: string, event: JobEvent): void {
  const conns = connectionsByUser.get(userId);
  if (!conns) return;
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of conns) {
    res.write(payload);
  }
}
