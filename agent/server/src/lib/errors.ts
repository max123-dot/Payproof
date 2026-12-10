import type { ApiFieldError } from "@payproof/shared";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_JSON"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "UNAUTHENTICATED"
  | "INVALID_CREDENTIALS"
  | "INVALID_PASSWORD"
  | "INVALID_RESET_TOKEN"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "WALLET_CHALLENGE_USED"
  | "WALLET_CHALLENGE_EXPIRED"
  | "WALLET_ALREADY_LINKED"
  | "INVOICE_IMMUTABLE"
  | "INVOICE_INVALID_STATE"
  | "INVOICE_DUPLICATE_PAYMENT"
  | "INVOICE_RECIPIENT_UNAVAILABLE"
  | "PAYMENT_ALREADY_RECORDED"
  | "RATE_LIMITED"
  | "CSRF_INVALID"
  | "ORIGIN_NOT_ALLOWED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

interface AppErrorOptions {
  details?: ApiFieldError[];
  retryAfterSeconds?: number;
  cause?: unknown;
}

/**
 * The only error type route handlers throw deliberately. Everything else that
 * reaches the error middleware is treated as an internal failure and its
 * message is never sent to the client.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: ApiFieldError[];
  readonly retryAfterSeconds?: number;

  constructor(status: number, code: ErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  static unauthenticated(message = "Authentication required."): AppError {
    return new AppError(401, "UNAUTHENTICATED", message);
  }

  static invalidCredentials(): AppError {
    return new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  static forbidden(message = "You do not have permission to perform this action."): AppError {
    return new AppError(403, "FORBIDDEN", message);
  }

  static notFound(message = "The requested resource was not found."): AppError {
    return new AppError(404, "NOT_FOUND", message);
  }

  static validation(message: string, details: ApiFieldError[]): AppError {
    return new AppError(422, "VALIDATION_ERROR", message, { details });
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002"
  );
}

export function isPrismaRecordMissing(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2025"
  );
}
