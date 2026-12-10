import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/database/prisma.js";
import {
  API,
  DEFAULT_PASSWORD,
  createAgent,
  csrfToken,
  newEmail,
  post,
  registerUser,
  resetDatabase,
  signedInUser,
} from "./helpers.js";

beforeEach(resetDatabase);

describe("registration", () => {
  it("creates an account without signing the user in", async () => {
    const agent = createAgent();
    const csrf = await csrfToken(agent);
    const email = newEmail();

    const response = await post(agent, csrf, "/auth/register", {
      email,
      password: DEFAULT_PASSWORD,
      fullName: "Ada Okafor",
    });

    expect(response.status).toBe(201);
    expect(response.body.data.message).toMatch(/Registration received/);

    const me = await agent.get(`${API}/auth/me`);
    expect(me.status).toBe(401);

    const stored = await prisma.user.findUnique({ where: { email } });
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored?.passwordHash).not.toContain(DEFAULT_PASSWORD);
  });

  it("normalises the email before storing it", async () => {
    const agent = createAgent();
    const csrf = await csrfToken(agent);
    const email = newEmail();

    await post(agent, csrf, "/auth/register", {
      email: `  ${email.toUpperCase()}  `,
      password: DEFAULT_PASSWORD,
      fullName: "Case Test",
    }).expect(201);

    const stored = await prisma.user.findUnique({ where: { email } });
    expect(stored).not.toBeNull();
  });

  it("returns an identical response when the email is already registered", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    const second = await post(agent, credentials.csrf, "/auth/register", {
      email: credentials.email,
      password: "another-long-password-value",
      fullName: "Someone Else",
    });

    expect(second.status).toBe(201);
    expect(second.body).toEqual({ data: { message: expect.any(String) } });
    expect(second.body.data.message).toBe(
      "Registration received. If this email is new, sign in with the password you chose. If you already had an account, use your existing password or reset it.",
    );
    expect(await prisma.user.count({ where: { email: credentials.email } })).toBe(1);
  });

  it("rejects malformed input with field-level details", async () => {
    const agent = createAgent();
    const csrf = await csrfToken(agent);

    const response = await post(agent, csrf, "/auth/register", {
      email: "not-an-email",
      password: "short",
      fullName: "A",
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    const fields = response.body.error.details.map((detail: { field: string }) => detail.field);
    expect(fields).toEqual(expect.arrayContaining(["email", "password", "fullName"]));
  });

  it("rejects unknown fields instead of silently dropping them", async () => {
    const agent = createAgent();
    const csrf = await csrfToken(agent);

    const response = await post(agent, csrf, "/auth/register", {
      email: newEmail(),
      password: DEFAULT_PASSWORD,
      fullName: "Strict Shape",
      role: "OWNER",
    });

    expect(response.status).toBe(422);
  });
});

describe("login and session lifecycle", () => {
  it("signs in and sets a hardened session cookie", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    const response = await post(agent, credentials.csrf, "/auth/login", {
      email: credentials.email,
      password: credentials.password,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe(credentials.email);
    expect(response.body.data.user).not.toHaveProperty("passwordHash");

    const cookies = response.headers["set-cookie"] as unknown as string[];
    const sessionCookie = cookies.find((cookie) => cookie.startsWith("pp_session="));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("SameSite=Lax");
    expect(sessionCookie).toContain("Path=/");
  });

  it("gives the same answer for a wrong password and an unknown account", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    const wrongPassword = await post(agent, credentials.csrf, "/auth/login", {
      email: credentials.email,
      password: "definitely-the-wrong-password",
    });
    const unknownAccount = await post(agent, credentials.csrf, "/auth/login", {
      email: newEmail("ghost"),
      password: "definitely-the-wrong-password",
    });

    expect(wrongPassword.status).toBe(401);
    expect(unknownAccount.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknownAccount.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(wrongPassword.body.error.message).toBe(unknownAccount.body.error.message);
  });

  it("locks an account after five failed attempts even for the right password", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await post(agent, credentials.csrf, "/auth/login", {
        email: credentials.email,
        password: `wrong-password-${attempt}`,
      });
      expect(response.status).toBe(401);
    }

    const locked = await post(agent, credentials.csrf, "/auth/login", {
      email: credentials.email,
      password: credentials.password,
    });

    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("RATE_LIMITED");
    expect(locked.headers["retry-after"]).toBeTruthy();
  });

  it("returns the current user and destroys the session on logout", async () => {
    const { agent, credentials } = await signedInUser();

    const me = await agent.get(`${API}/auth/me`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(credentials.email);

    await post(agent, credentials.csrf, "/auth/logout").expect(200);

    const afterLogout = await agent.get(`${API}/auth/me`);
    expect(afterLogout.status).toBe(401);
    expect(await prisma.session.count()).toBe(0);
  });

  it("lists sessions and marks the caller's session as current", async () => {
    const { agent } = await signedInUser();

    const response = await agent.get(`${API}/auth/sessions`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].current).toBe(true);
    expect(response.body.data[0]).not.toHaveProperty("tokenHash");
  });

  it("rejects an unauthenticated session list", async () => {
    const response = await createAgent().get(`${API}/auth/sessions`);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rotates the session token on every sign-in", async () => {
    const agent = createAgent();
    const credentials = await registerUser(agent);

    const first = await post(agent, credentials.csrf, "/auth/login", {
      email: credentials.email,
      password: credentials.password,
    });
    const firstCookie = (first.headers["set-cookie"] as unknown as string[]).find((cookie) =>
      cookie.startsWith("pp_session="),
    );

    const second = await post(agent, credentials.csrf, "/auth/login", {
      email: credentials.email,
      password: credentials.password,
    });
    const secondCookie = (second.headers["set-cookie"] as unknown as string[]).find((cookie) =>
      cookie.startsWith("pp_session="),
    );

    expect(firstCookie).not.toBe(secondCookie);
    expect(await prisma.session.count()).toBe(1);
  });
});
