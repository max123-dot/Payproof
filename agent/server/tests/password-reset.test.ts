import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/database/prisma.js";
import {
  API,
  DEFAULT_PASSWORD,
  countEmails,
  createAgent,
  csrfToken,
  latestResetToken,
  login,
  newEmail,
  post,
  registerUser,
  resetDatabase,
  signedInUser,
} from "./helpers.js";

beforeEach(resetDatabase);

const NEW_PASSWORD = "a-brand-new-long-password";

describe("password reset", () => {
  it("emails a single-use token and resets the password", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);
    const before = await countEmails();

    const requested = await post(agent, credentials.csrf, "/auth/forgot-password", {
      email: credentials.email,
    });

    expect(requested.status).toBe(200);
    expect(await countEmails()).toBe(before + 1);

    const token = await latestResetToken(credentials.email);
    expect(token.length).toBeGreaterThanOrEqual(32);

    const reset = await post(agent, credentials.csrf, "/auth/reset-password", {
      token,
      password: NEW_PASSWORD,
    });
    expect(reset.status).toBe(200);

    await login(agent, credentials.email, NEW_PASSWORD, credentials.csrf);

    const oldPassword = await post(agent, credentials.csrf, "/auth/login", {
      email: credentials.email,
      password: credentials.password,
    });
    expect(oldPassword.status).toBe(401);

    const reused = await post(agent, credentials.csrf, "/auth/reset-password", {
      token,
      password: "yet-another-long-password",
    });
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe("INVALID_RESET_TOKEN");
  });

  it("does not reveal whether an email is registered", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    const known = await post(agent, credentials.csrf, "/auth/forgot-password", {
      email: credentials.email,
    });

    const before = await countEmails();
    const unknownEmail = newEmail("ghost");
    const unknown = await post(agent, credentials.csrf, "/auth/forgot-password", {
      email: unknownEmail,
    });

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(unknown.body.data.message).toBe(known.body.data.message);
    expect(await countEmails()).toBe(before);
  });

  it("rejects an expired token", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    await post(agent, credentials.csrf, "/auth/forgot-password", {
      email: credentials.email,
    }).expect(200);
    const token = await latestResetToken(credentials.email);

    await prisma.passwordResetToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const response = await post(agent, credentials.csrf, "/auth/reset-password", {
      token,
      password: NEW_PASSWORD,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_RESET_TOKEN");
  });

  it("rejects a token that was never issued", async () => {
    const agent = createAgent();
    const csrf = await csrfToken(agent);

    const response = await post(agent, csrf, "/auth/reset-password", {
      token: "x".repeat(64),
      password: NEW_PASSWORD,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_RESET_TOKEN");
  });

  it("invalidates every other session when the password is reset", async () => {
    const first = await signedInUser();

    const secondAgent = createAgent();
    await login(secondAgent, first.credentials.email, first.credentials.password);
    expect((await secondAgent.get(`${API}/auth/me`)).status).toBe(200);

    await post(first.agent, first.credentials.csrf, "/auth/forgot-password", {
      email: first.credentials.email,
    }).expect(200);
    const token = await latestResetToken(first.credentials.email);

    await post(first.agent, first.credentials.csrf, "/auth/reset-password", {
      token,
      password: NEW_PASSWORD,
    }).expect(200);

    expect((await first.agent.get(`${API}/auth/me`)).status).toBe(401);
    expect((await secondAgent.get(`${API}/auth/me`)).status).toBe(401);
  });
});

describe("password change", () => {
  it("requires the current password", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await post(agent, credentials.csrf, "/auth/change-password", {
      currentPassword: "not-the-current-password",
      newPassword: NEW_PASSWORD,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_PASSWORD");
  });

  it("refuses to reuse the current password", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await post(agent, credentials.csrf, "/auth/change-password", {
      currentPassword: credentials.password,
      newPassword: credentials.password,
    });

    expect(response.status).toBe(422);
    expect(response.body.error.details[0].field).toBe("newPassword");
  });

  it("changes the password, rotates the caller's session, and revokes the rest", async () => {
    const { agent, credentials } = await signedInUser();

    const otherAgent = createAgent();
    await login(otherAgent, credentials.email, credentials.password);
    expect((await otherAgent.get(`${API}/auth/me`)).status).toBe(200);

    const response = await post(agent, credentials.csrf, "/auth/change-password", {
      currentPassword: credentials.password,
      newPassword: NEW_PASSWORD,
    });
    expect(response.status).toBe(200);

    // The caller keeps working on a freshly issued session.
    expect((await agent.get(`${API}/auth/me`)).status).toBe(200);
    // Every other device is signed out.
    expect((await otherAgent.get(`${API}/auth/me`)).status).toBe(401);

    // And the new password is the one that works.
    const fresh = createAgent();
    await login(fresh, credentials.email, NEW_PASSWORD);
  });
});

describe("password hashing policy", () => {
  it("stores Argon2id hashes with the documented parameters", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    const stored = await prisma.user.findUnique({ where: { email: credentials.email } });
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored?.passwordHash).not.toContain(DEFAULT_PASSWORD);
  });
});
