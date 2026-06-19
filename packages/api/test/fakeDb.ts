import { v4 as uuidv4 } from "uuid";
import { Db } from "../src/db";

export function createFakeDb(): Db {
  const users = new Map<string, { id: string; email: string; passwordHash: string }>();
  const jobs = new Map<string, any>();
  const results = new Map<string, any>();

  return {
    async createUser(email, passwordHash) {
      const user = { id: uuidv4(), email, passwordHash };
      users.set(user.id, user);
      return user as any;
    },
    async findUserByEmail(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async createJob(input) {
      const job = {
        id: uuidv4(),
        userId: input.userId,
        gcsObjectPath: input.gcsObjectPath,
        originalFilename: input.originalFilename,
        mimeType: input.mimeType,
        status: "pending",
        attemptCount: 0,
        errorMessage: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      jobs.set(job.id, job);
      return job as any;
    },
    async listJobs(opts) {
      let rows = [...jobs.values()]
        .filter((j) => j.userId === opts.userId)
        .filter((j) => (opts.status ? (Array.isArray(opts.status) ? opts.status.includes(j.status) : j.status === opts.status) : true))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((job) => ({ job, result: results.get(job.id) ?? null }));

      if (opts.flaggedOnly) rows = rows.filter((r) => r.result?.flagged);
      if (opts.cursor) {
        rows = rows.filter((r) => r.job.createdAt.getTime() < opts.cursor!.createdAt.getTime());
      }
      return rows.slice(0, opts.limit) as any;
    },
    async getJobById(jobId, userId) {
      const job = jobs.get(jobId);
      if (!job || job.userId !== userId) return null;
      return { job, result: results.get(jobId) ?? null } as any;
    },
    async resetJobForRetry(jobId) {
      const job = jobs.get(jobId);
      if (job) {
        job.status = "pending";
        job.attemptCount = 0;
        job.errorMessage = null;
      }
    },
    async deleteJob(jobId) {
      jobs.delete(jobId);
      results.delete(jobId);
    },
    // test helpers, not part of Db type but handy to seed state directly
    _setJobStatus(jobId: string, status: string) {
      const job = jobs.get(jobId);
      if (job) job.status = status;
    },
    _setResult(jobId: string, result: any) {
      results.set(jobId, result);
    },
  } as any;
}
