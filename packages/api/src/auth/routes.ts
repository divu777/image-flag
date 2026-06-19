import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Db } from "../db";
import { asyncHandler } from "../middleware/asyncHandler";
import { signAccessToken, signRefreshToken, verifyToken } from "./jwt";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const REFRESH_COOKIE = "refresh_token";

export function createAuthRouter(db: Db, jwtSecret: string) {
  const router = Router();

  router.post("/signup", asyncHandler(async (req, res) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid email or password (min 8 chars)" });
    }
    const { email, password } = parsed.data;

    const existing = await db.findUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: "Email already registered" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.createUser(email, passwordHash);
    return issueTokens(res, jwtSecret, { sub: user.id, email: user.email });
  }));

  router.post("/login", asyncHandler(async (req, res) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid email or password" });
    }
    const { email, password } = parsed.data;

    const user = await db.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    return issueTokens(res, jwtSecret, { sub: user.id, email: user.email });
  }));

  router.post("/refresh", asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) {
      return res.status(401).json({ error: "Missing refresh token" });
    }
    try {
      const payload = verifyToken(token, jwtSecret);
      return issueTokens(res, jwtSecret, { sub: payload.sub, email: payload.email });
    } catch {
      return res.status(401).json({ error: "Invalid or expired refresh token" });
    }
  }));

  router.post("/logout", asyncHandler(async (_req, res) => {
    res.clearCookie(REFRESH_COOKIE);
    return res.status(204).send();
  }));

  return router;
}

function issueTokens(res: any, jwtSecret: string, payload: { sub: string; email: string }) {
  const accessToken = signAccessToken(payload, jwtSecret);
  const refreshToken = signRefreshToken(payload, jwtSecret);
  res.cookie(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return res.status(200).json({ accessToken, userId: payload.sub, email: payload.email });
}
