import { Response, NextFunction } from "express";
import { RateLimiterRedis } from "rate-limiter-flexible";
import Redis from "ioredis";
import { AuthedRequest } from "../auth/middleware";

export function createUploadRateLimiter(redisClient: Redis) {
  const limiter = new RateLimiterRedis({
    storeClient: redisClient,
    keyPrefix: "rl:upload",
    points: 10,
    duration: 60,
  });

  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      await limiter.consume(req.userId!);
      next();
    } catch {
      res.status(429).json({ error: "Too many uploads, please slow down" });
    }
  };
}
