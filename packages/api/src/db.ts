import { createPrismaClient, JobStatus } from "@media-pipeline/shared";

export type Db = ReturnType<typeof createDb>;

export function createDb(databaseUrl: string) {
  const prisma = createPrismaClient(databaseUrl);

  return {
    async createUser(email: string, passwordHash: string) {
      return prisma.user.create({ data: { email, passwordHash } });
    },

    async findUserByEmail(email: string) {
      return prisma.user.findUnique({ where: { email } });
    },

    async createJob(input: {
      userId: string;
      gcsObjectPath: string;
      originalFilename: string;
      mimeType: string;
    }) {
      return prisma.job.create({ data: input });
    },

    async listJobs(opts: {
      userId: string;
      status?: JobStatus | JobStatus[];
      flaggedOnly?: boolean;
      cursor?: { createdAt: Date; id: string };
      limit: number;
    }) {
      const rows = await prisma.job.findMany({
        where: {
          userId: opts.userId,
          ...(opts.status ? { status: Array.isArray(opts.status) ? { in: opts.status } : opts.status } : {}),
          ...(opts.flaggedOnly ? { result: { flagged: true } } : {}),
          ...(opts.cursor
            ? {
                OR: [
                  { createdAt: { lt: opts.cursor.createdAt } },
                  { createdAt: opts.cursor.createdAt, id: { lt: opts.cursor.id } },
                ],
              }
            : {}),
        },
        include: { result: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: opts.limit,
      });

      return rows.map((job) => ({ job, result: job.result }));
    },

    async getJobById(jobId: string, userId: string) {
      const job = await prisma.job.findFirst({ where: { id: jobId, userId }, include: { result: true } });
      if (!job) return null;
      return { job, result: job.result };
    },

    async resetJobForRetry(jobId: string) {
      await prisma.job.update({
        where: { id: jobId },
        data: { status: "pending", attemptCount: 0, errorMessage: null },
      });
    },

    async deleteJob(jobId: string) {
      await prisma.$transaction([
        prisma.jobResult.deleteMany({ where: { jobId } }),
        prisma.job.delete({ where: { id: jobId } }),
      ]);
    },
  };
}
