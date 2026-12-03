import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { config as loadEnv } from "dotenv";

/**
 * Applies committed migrations to the dedicated test database before the suite
 * runs. Using `migrate deploy` (not `db push`) means the tests exercise the
 * exact migration history that production will apply.
 */
export default function globalSetup(): void {
  const serverDir = path.resolve(import.meta.dirname, "..");
  loadEnv({ path: path.resolve(serverDir, "../.env"), override: false });

  const databaseUrl =
    process.env.TEST_DATABASE_URL ?? "postgresql://payproof@127.0.0.1:55432/payproof_test";

  execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["prisma", "migrate", "deploy"], {
    cwd: serverDir,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: "test" },
  });
}
