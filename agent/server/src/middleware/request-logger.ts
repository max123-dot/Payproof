import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger.js";

/**
 * Access logging without bodies, cookies, or tokens. Query strings are omitted
 * so reset tokens and filters never reach the log stream.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const entry = {
      correlationId: req.correlationId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
      ip: req.ip,
    };
    if (res.statusCode >= 500) logger.error(entry, "Request failed");
    else if (res.statusCode >= 400) logger.warn(entry, "Request rejected");
    else logger.info(entry, "Request completed");
  });

  next();
}
