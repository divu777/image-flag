import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { createFakeDb } from "./fakeDb";

function buildApp(overrides: Partial<any> = {}) {
  const db = overrides.db ?? createFakeDb();
  const publisher = overrides.publisher ?? { publishFreshJob: async () => {} };
  const app = createApp({
    db,
    storage: { upload: async () => {}, getSignedUrl: async () => "https://signed.example/x", delete: async () => {} },
    publisher,
    jwtSecret: "test-secret",
    uploadRateLimiter: (_req: any, _res: any, next: any) => next(),
  });
  return { app, db, publisher };
}

async function signUpAndGetToken(app: any) {
  const res = await request(app).post("/api/auth/signup").send({
    email: "u@example.com",
    password: "password123",
  });
  return res.body.accessToken as string;
}

describe("jobs", () => {
  it("rejects an upload with an unsupported file type", async () => {
    const { app } = buildApp();
    const token = await signUpAndGetToken(app);

    const res = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .attach("image", Buffer.from("not an image"), { filename: "doc.txt", contentType: "text/plain" });

    expect(res.status).toBe(400);
  });

  it("rejects an upload exceeding the 5MB limit", async () => {
    const { app } = buildApp();
    const token = await signUpAndGetToken(app);

    const bigBuffer = Buffer.alloc(6 * 1024 * 1024, 1);
    const res = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .attach("image", bigBuffer, { filename: "big.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(413);
  });

  it("accepts a valid JPG upload, creates a pending job, and publishes it", async () => {
    let published: string | null = null;
    const { app } = buildApp({ publisher: { publishFreshJob: async (id: string) => { published = id; } } });
    const token = await signUpAndGetToken(app);

    const res = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .attach("image", Buffer.from([0xff, 0xd8, 0xff]), { filename: "photo.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(201);
    expect(res.body.jobId).toBeTruthy();
    expect(res.body.status).toBe("pending");
    expect(published).toBe(res.body.jobId);
  });

  it("returns only the requesting user's jobs from the list endpoint", async () => {
    const { app, db } = buildApp();
    const tokenA = await signUpAndGetToken(app);
    const resB = await request(app).post("/api/auth/signup").send({ email: "other@example.com", password: "password123" });
    const tokenB = resB.body.accessToken;

    await request(app).post("/api/jobs").set("Authorization", `Bearer ${tokenA}`).attach("image", Buffer.from([0xff, 0xd8]), { filename: "a.jpg", contentType: "image/jpeg" });
    await request(app).post("/api/jobs").set("Authorization", `Bearer ${tokenB}`).attach("image", Buffer.from([0xff, 0xd8]), { filename: "b.jpg", contentType: "image/jpeg" });

    const listA = await request(app).get("/api/jobs").set("Authorization", `Bearer ${tokenA}`);
    expect(listA.body.items).toHaveLength(1);
    expect(listA.body.items[0].originalFilename).toBe("a.jpg");
  });

  it("rejects retry on a job that is not in failed status", async () => {
    const { app } = buildApp();
    const token = await signUpAndGetToken(app);
    const upload = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${token}`)
      .attach("image", Buffer.from([0xff, 0xd8]), { filename: "a.jpg", contentType: "image/jpeg" });

    const res = await request(app).post(`/api/jobs/${upload.body.jobId}/retry`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it("returns 404 for a job belonging to another user", async () => {
    const { app } = buildApp();
    const tokenA = await signUpAndGetToken(app);
    const resB = await request(app).post("/api/auth/signup").send({ email: "other2@example.com", password: "password123" });
    const tokenB = resB.body.accessToken;

    const upload = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${tokenA}`)
      .attach("image", Buffer.from([0xff, 0xd8]), { filename: "a.jpg", contentType: "image/jpeg" });

    const res = await request(app).get(`/api/jobs/${upload.body.jobId}`).set("Authorization", `Bearer ${tokenB}`);
    expect(res.status).toBe(404);
  });
});
