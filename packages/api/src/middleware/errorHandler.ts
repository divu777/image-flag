import { Request, Response, NextFunction } from "express";
import multer from "multer";

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File exceeds 5MB limit" });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err?.message === "UNSUPPORTED_FILE_TYPE") {
    return res.status(400).json({ error: "Only JPG, PNG, and WEBP files are accepted" });
  }

  console.error(err);
  return res.status(500).json({ error: "Internal server error" });
}
