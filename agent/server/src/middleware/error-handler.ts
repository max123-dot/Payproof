import type { NextFunction, Request, Response } from "express";
import type { ApiErrorBody } from "@payproof/shared";
import {
  AppError,
  isAppError,
  isPrismaRecordMissing,
  isPrismaUniqueViolation,
} from "../lib/errors.js";
import { logger } from "../lib/logger.js";

interface BodyParserError {
  type?: string;
  status?: number;
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as BodyParserError).type === "string"
  );
}

function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;

  if (isBodyParserError(error)) {
    if (error.type === "entity.parse.failed") {
      return new AppError(400, "INVALID_JSON", "Request body is not valid JSON.");
    }
    if (error.type === "entity.too.large") {
      return new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
    }
  }

  if (isPrismaUniqueViolation(error)) {
    return new AppError(409, "CONFLICT", "A record with those details already exists.");
  }
  if (isPrismaRecordMissing(error)) {
    return AppError.notFound();
  }

  return new AppError(500, "INTERNAL_ERROR", "An unexpected error occurred. Please try again.");
}

/**
 * Central error boundary. Only `AppError` messages reach the client; unknown
 * errors become a generic 500 carrying the correlation ID (SECURITY.md §6.2).
 */
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const appError = toAppError(error);
  const correlationId = req.correlationId ?? "unknown";

  if (appError.status >= 500) {
    logger.error(
      { err: error, correlationId, method: req.method, path: req.path },
      "Unhandled request error",
    );
  } else if (appError.status >= 400) {
    logger.warn(
      {
        correlationId,
        method: req.method,
        path: req.path,
        code: appError.code,
        status: appError.status,
      },
      "Request rejected",
    );
  }

  if (appError.retryAfterSeconds !== undefined) {
    res.setHeader("Retry-After", String(appError.retryAfterSeconds));
  }

  const body: ApiErrorBody = {
    error: {
      code: appError.code,
      message: appError.message,
      correlationId,
      ...(appError.details ? { details: appError.details } : {}),
    },
  };

  res.status(appError.status).json(body);
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`No route matches ${req.method} ${req.path}.`));
}
