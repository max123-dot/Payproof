import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "./api";

/**
 * Maps server-side Zod issues onto the matching form fields and returns a
 * form-level message for anything that is not field-specific.
 */
export function applyApiFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
): string | null {
  if (error instanceof ApiError) {
    if (error.details && error.details.length > 0) {
      for (const detail of error.details) {
        setError(detail.field as Path<T>, { type: "server", message: detail.message });
      }
      return null;
    }
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export function correlationIdOf(error: unknown): string | undefined {
  return error instanceof ApiError ? error.correlationId : undefined;
}
