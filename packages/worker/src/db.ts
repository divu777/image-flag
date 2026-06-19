import { createPrismaClient, PipelineResult } from "@media-pipeline/shared";

export function createDb(databaseUrl: string) {
  const prisma = createPrismaClient(databaseUrl);

  return {
    async markProcessing(jobId: string) {
      await prisma.job.update({ where: { id: jobId }, data: { status: "processing" } });
    },

    async markFailed(jobId: string, errorMessage: string) {
      await prisma.job.update({ where: { id: jobId }, data: { status: "failed", errorMessage } });
    },

    async incrementAttempt(jobId: string) {
      await prisma.job.update({ where: { id: jobId }, data: { attemptCount: { increment: 1 } } });
    },

    async resetAttempt(jobId: string) {
      await prisma.job.update({
        where: { id: jobId },
        data: { attemptCount: 0, status: "pending", errorMessage: null },
      });
    },

    async saveResult(jobId: string, result: PipelineResult) {
      await prisma.jobResult.create({
        data: {
          jobId,
          caption: result.caption,
          labels: result.labels ?? undefined,
          flagged: result.flagged,
          flaggedCategory: result.flaggedCategory,
        },
      });
      await prisma.job.update({ where: { id: jobId }, data: { status: "succeeded" } });
    },

    async getObjectPath(jobId: string): Promise<string> {
      const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
      return job.gcsObjectPath;
    },

    async getUserId(jobId: string): Promise<string> {
      const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
      return job.userId;
    },

    // Jobs left in pending/processing past this age have lost their queue
    // message somewhere (publish failure, dead-letter misroute, broker
    // restart with no persistent volume, etc.) — nothing will ever wake
    // them up on its own, so they need to be found and requeued explicitly.
    async findStaleActiveJobs(olderThanMs: number) {
      return prisma.job.findMany({
        where: {
          status: { in: ["pending", "processing"] },
          updatedAt: { lt: new Date(Date.now() - olderThanMs) },
        },
      });
    },
  };
}
