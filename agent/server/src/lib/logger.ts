import pino from "pino";
import { env } from "../config/env.js";

/**
 * Structured logger with redaction applied centrally (SECURITY.md §6.4).
 * Call sites never pass credentials; the redaction list is defence in depth
 * for accidental `logger.info({ body })` style calls.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "payproof-api", env: env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "req.headers.cookie",
      "req.headers.authorization",
      "req.headers['x-csrf-token']",
      "password",
      "*.password",
      "*.currentPassword",
      "*.newPassword",
      "*.token",
      "*.tokenHash",
      "*.passwordHash",
      "*.resetUrl",
    ],
    censor: "[redacted]",
  },
});
