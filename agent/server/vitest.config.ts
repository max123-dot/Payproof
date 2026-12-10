import { config as loadEnv } from "dotenv";
import { defineConfig } from "vitest/config";

loadEnv({ path: "../.env" });

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgresql://payproof@127.0.0.1:55432/payproof_test";

// `dotenv` above already populated DATABASE_URL with the development value, and
// Vitest's `env` option does not override variables that are already set. Force
// the test database here so the suite (and `resetDatabase`) can never touch the
// development database.
process.env.DATABASE_URL = testDatabaseUrl;

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["./tests/global-setup.ts"],
    setupFiles: ["./tests/setup.ts"],
    // The integration suite shares one PostgreSQL database; truncating tables
    // between parallel files would corrupt results.
    fileParallelism: false,
    hookTimeout: 60_000,
    testTimeout: 30_000,
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      APP_ORIGIN: "http://localhost:5173",
      DATABASE_URL: testDatabaseUrl,
      COOKIE_SECURE: "false",
      TRUST_PROXY: "0",
      CSRF_SECRET: "test-csrf-secret-that-is-at-least-32-bytes-long!!",
      RATE_LIMIT_WINDOW_MS: "900000",
      RATE_LIMIT_LOGIN_IP_MAX: "10",
      RATE_LIMIT_LOGIN_ACCOUNT_MAX: "5",
      RATE_LIMIT_REGISTER_MAX: "5",
      RATE_LIMIT_PASSWORD_RESET_MAX: "5",
      RATE_LIMIT_CSRF_MAX: "60",
      RATE_LIMIT_API_MAX: "300",
    },
  },
});
