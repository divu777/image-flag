import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { createFakeDb } from "./fakeDb";

function buildApp() {
  return createApp({
    db: createFakeDb(),
    storage: { upload: async () => {}, getSignedUrl: async () => "https://signed.example/x" },
    publisher: { publishFreshJob: async () => {} },
    jwtSecret: "test-secret",
    uploadRateLimiter: (_req: any, _res: any, next: any) => next(),
  });
}

describe("auth", () => {
  let app: ReturnType<typeof buildApp>;
  beforeEach(() => {
    app = buildApp();
  });

  it("signs up a new user and returns an access token", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      email: "a@example.com",
      password: "password123",
    });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
  });

  it("rejects signup with an invalid password (too short)", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      email: "a@example.com",
      password: "short",
    });
    expect(res.status).toBe(400);
  });

  it("rejects duplicate signup with the same email", async () => {
    await request(app).post("/api/auth/signup").send({ email: "a@example.com", password: "password123" });
    const res = await request(app).post("/api/auth/signup").send({ email: "a@example.com", password: "password123" });
    expect(res.status).toBe(409);
  });

  it("logs in with correct credentials", async () => {
    await request(app).post("/api/auth/signup").send({ email: "a@example.com", password: "password123" });
    const res = await request(app).post("/api/auth/login").send({ email: "a@example.com", password: "password123" });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
  });

  it("rejects login with wrong password", async () => {
    await request(app).post("/api/auth/signup").send({ email: "a@example.com", password: "password123" });
    const res = await request(app).post("/api/auth/login").send({ email: "a@example.com", password: "wrongpass" });
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated requests to job endpoints", async () => {
    const res = await request(app).get("/api/jobs");
    expect(res.status).toBe(401);
  });

  it("rejects requests with an invalid token", async () => {
    const res = await request(app).get("/api/jobs").set("Authorization", "Bearer not-a-real-token");
    expect(res.status).toBe(401);
  });
});
