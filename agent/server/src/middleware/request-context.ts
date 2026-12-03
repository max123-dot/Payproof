import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Assigns a correlation ID to every request so client error reports can be
 * matched to a server log line without exposing internals (SECURITY.md §6.2).
 */
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const supplied = req.get("x-request-id");
  const correlationId = supplied && SAFE_REQUEST_ID.test(supplied) ? supplied : randomUUID();
  req.correlationId = correlationId;
  req.validated = {};
  res.setHeader("x-request-id", correlationId);
  next();
}
