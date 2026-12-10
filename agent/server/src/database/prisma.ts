import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../config/env.js";
import { PrismaClient } from "../generated/prisma/client.js";

/**
 * Exactly one Prisma client per process (TIME_SPACE_COMPLEXITY.md §3.4).
 * The pool size is configured explicitly and documented in `.env.example`.
 */
const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
  max: env.DATABASE_POOL_MAX,
});

export const prisma = new PrismaClient({
  adapter,
  log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

let disconnectPromise: Promise<void> | null = null;

/**
 * Disconnects the client and its pg pool exactly once. A second call returns
 * the same promise instead of touching an already-ended pool.
 */
export function disconnectPrisma(): Promise<void> {
  disconnectPromise ??= prisma.$disconnect();
  return disconnectPromise;
}
