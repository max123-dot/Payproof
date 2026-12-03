import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

/**
 * Single source of truth for configuration (SECURITY.md §1.3).
 *
 * The process must fail loudly at boot when a value is missing or malformed.
 * There are no fallback secrets: `CSRF_SECRET` has no default and a production
 * build refuses to start without TLS cookies and an SMTP transport.
 */
for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "..", ".env"),
]) {
  if (existsSync(candidate)) {
    loadEnv({ path: candidate, override: false, quiet: true });
    break;
  }
}

const booleanString = z
  .enum(["true", "false"], { message: "Expected 'true' or 'false'" })
  .transform((value) => value === "true");

const appOrigin = z
  .string()
  .url("APP_ORIGIN must be a valid URL")
  .transform((value) => value.replace(/\/+$/, ""))
  .refine((value) => {
    try {
      return new URL(value).origin === value;
    } catch {
      return false;
    }
  }, "APP_ORIGIN must be a bare origin, e.g. https://app.example.com");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    APP_ORIGIN: appOrigin,
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    TEST_DATABASE_URL: z.string().min(1).optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

    SESSION_COOKIE_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,32}$/, "SESSION_COOKIE_NAME must be a simple cookie name")
      .default("pp_session"),
    CSRF_COOKIE_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,32}$/, "CSRF_COOKIE_NAME must be a simple cookie name")
      .default("pp_csrf"),
    CSRF_SECRET: z.string().min(32, "CSRF_SECRET must be at least 32 characters"),
    COOKIE_SECURE: booleanString.default(false),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),

    SMTP_URL: z.string().min(1).optional(),
    MAIL_FROM: z.string().min(3).optional(),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1_000).max(86_400_000).default(900_000),
    RATE_LIMIT_LOGIN_IP_MAX: z.coerce.number().int().min(1).max(1_000).default(10),
    RATE_LIMIT_LOGIN_ACCOUNT_MAX: z.coerce.number().int().min(1).max(1_000).default(5),
    RATE_LIMIT_REGISTER_MAX: z.coerce.number().int().min(1).max(1_000).default(5),
    RATE_LIMIT_PASSWORD_RESET_MAX: z.coerce.number().int().min(1).max(1_000).default(5),
    RATE_LIMIT_CSRF_MAX: z.coerce.number().int().min(1).max(10_000).default(60),
    RATE_LIMIT_API_MAX: z.coerce.number().int().min(1).max(100_000).default(300),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production") {
      if (!value.COOKIE_SECURE) {
        ctx.addIssue({
          code: "custom",
          path: ["COOKIE_SECURE"],
          message: "COOKIE_SECURE must be true in production",
        });
      }
      if (!value.APP_ORIGIN.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["APP_ORIGIN"],
          message: "APP_ORIGIN must use HTTPS in production",
        });
      }
      if (!value.SMTP_URL) {
        ctx.addIssue({
          code: "custom",
          path: ["SMTP_URL"],
          message: "SMTP_URL is required in production (password reset delivery)",
        });
      }
      if (!value.MAIL_FROM) {
        ctx.addIssue({
          code: "custom",
          path: ["MAIL_FROM"],
          message: "MAIL_FROM is required in production",
        });
      }
    }
    if (value.NODE_ENV === "test" && !value.TEST_DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["TEST_DATABASE_URL"],
        message: "TEST_DATABASE_URL is required when NODE_ENV=test",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const summary = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration — ${summary}`);
}

export const env = Object.freeze(parsed.data);

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
export const isDevelopment = env.NODE_ENV === "development";
