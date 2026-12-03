import { afterAll } from "vitest";
import { prisma } from "../src/database/prisma.js";

// Each test file gets its own module registry (and therefore its own Prisma
// client). Close the pool so the process can exit cleanly.
afterAll(async () => {
  await prisma.$disconnect();
});
