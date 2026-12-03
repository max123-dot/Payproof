import type { RequestHandler } from "express";
import type { ApiFieldError } from "@payproof/shared";
import type { ZodType } from "zod";
import { AppError } from "../lib/errors.js";

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Zod at every trust boundary (SECURITY.md §4.1). Parsed output — with
 * transforms such as email normalization applied — is stored on
 * `req.validated`, never merged back into the raw request.
 */
export function validateRequest(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const details: ApiFieldError[] = [];

    for (const source of ["params", "query", "body"] as const) {
      const schema = schemas[source];
      if (!schema) continue;
      const result = schema.safeParse(req[source]);
      if (result.success) {
        req.validated[source] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.length > 0 ? issue.path.join(".") : source,
            message: issue.message,
          });
        }
      }
    }

    if (details.length > 0) {
      throw AppError.validation("Some fields need attention.", details);
    }
    next();
  };
}
