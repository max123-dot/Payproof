import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/database/prisma.js";
import { resetRateLimits } from "../src/lib/rate-limit.js";

export const ORIGIN = "http://localhost:5173";
export const API = "/api/v1";
export const OUTBOX_DIR = path.resolve(import.meta.dirname, "../../.local/mail-outbox");

export type Agent = ReturnType<typeof request.agent>;

export function createAgent(): Agent {
  return request.agent(createApp());
}

export function newEmail(prefix = "user"): string {
  return `${prefix}-${randomUUID()}@example.com`;
}

/** Issues a CSRF token and sets the matching HttpOnly cookie on the agent. */
export async function csrfToken(agent: Agent): Promise<string> {
  const response = await agent.get(`${API}/auth/csrf`).expect(200);
  return response.body.data.csrfToken as string;
}

export function post(agent: Agent, token: string, url: string, body: unknown = {}) {
  return agent
    .post(`${API}${url}`)
    .set("Origin", ORIGIN)
    .set("X-CSRF-Token", token)
    .send(body as object);
}

export function patch(agent: Agent, token: string, url: string, body: unknown = {}) {
  return agent
    .patch(`${API}${url}`)
    .set("Origin", ORIGIN)
    .set("X-CSRF-Token", token)
    .send(body as object);
}

export function del(agent: Agent, token: string, url: string) {
  return agent.delete(`${API}${url}`).set("Origin", ORIGIN).set("X-CSRF-Token", token);
}

export interface Credentials {
  email: string;
  password: string;
  fullName: string;
  csrf: string;
}

export const DEFAULT_PASSWORD = "correct-horse-battery-staple";

export async function registerUser(
  agent: Agent,
  overrides: Partial<Credentials> = {},
): Promise<Credentials> {
  const csrf = overrides.csrf ?? (await csrfToken(agent));
  const credentials: Credentials = {
    email: overrides.email ?? newEmail(),
    password: overrides.password ?? DEFAULT_PASSWORD,
    fullName: overrides.fullName ?? "Test Owner",
    csrf,
  };

  await post(agent, csrf, "/auth/register", {
    email: credentials.email,
    password: credentials.password,
    fullName: credentials.fullName,
  }).expect(201);

  return credentials;
}

export async function login(
  agent: Agent,
  email: string,
  password: string,
  csrf?: string,
): Promise<void> {
  const token = csrf ?? (await csrfToken(agent));
  await post(agent, token, "/auth/login", { email, password }).expect(200);
}

/** Registers and signs in, returning the agent plus the credentials. */
export async function signedInUser(
  overrides: Partial<Credentials> = {},
): Promise<{ agent: Agent; credentials: Credentials }> {
  const agent = createAgent();
  const credentials = await registerUser(agent, overrides);
  await login(agent, credentials.email, credentials.password, credentials.csrf);
  return { agent, credentials };
}

/**
 * Truncates every application table between tests. Refuses to run against a
 * database whose name does not end in `_test`: this is destructive and must
 * never touch development or production data.
 */
export async function resetDatabase(): Promise<void> {
  const databaseName = new URL(env.DATABASE_URL).pathname.replace(/^\//, "");
  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to truncate "${databaseName}": resetDatabase only runs against a *_test database.`,
    );
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "UnmatchedTransfer", "ChainTransaction", "PaymentWatcherCursor", "InvoiceEvent", "Invoice", "WalletChallenge", "Wallet", "ActivityEvent", "BusinessMember", "Business", "PasswordResetToken", "Session", "User" RESTART IDENTITY CASCADE',
  );
  resetRateLimits();
}

export async function countEmails(): Promise<number> {
  try {
    const files = await readdir(OUTBOX_DIR);
    return files.filter((file) => file.endsWith(".eml")).length;
  } catch {
    return 0;
  }
}

/**
 * Recovers the newest reset token for an address from the development outbox.
 * The database stores only a SHA-256 digest, so the outbox is the only place a
 * test can read the token — exactly like a real user's inbox.
 */
export async function latestResetToken(email: string): Promise<string> {
  let files: string[];
  try {
    files = await readdir(OUTBOX_DIR);
  } catch {
    throw new Error("Mail outbox does not exist; no reset email was written");
  }

  const candidates = files
    .filter((file) => file.endsWith(".eml"))
    .sort()
    .reverse();
  for (const file of candidates) {
    const content = await readFile(path.join(OUTBOX_DIR, file), "utf8");
    if (!content.includes(`To: ${email}`)) continue;
    const match = /reset-password\?token=([A-Za-z0-9_-]+)/.exec(content);
    if (match?.[1]) return decodeURIComponent(match[1]);
  }

  throw new Error(`No reset email found for ${email}`);
}
