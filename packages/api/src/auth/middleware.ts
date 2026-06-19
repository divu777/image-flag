import { Request, Response, NextFunction } from "express";
import { verifyToken } from "./jwt";

export interface AuthedRequest extends Request {
  userId?: string;
  userEmail?: string;
}

export function requireAuth(secret: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const headerToken = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
    const queryToken = typeof req.query.token === "string" ? req.query.token : undefined;
    const token = headerToken ?? queryToken;

    if (!token) {
      return res.status(401).json({ error: "Missing access token" });
    }

    try {
      const payload = verifyToken(token, secret);
      req.userId = payload.sub;
      req.userEmail = payload.email;
      next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired access token" });
    }
  };
}
