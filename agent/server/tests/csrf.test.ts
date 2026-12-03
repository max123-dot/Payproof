import { beforeEach, describe, expect, it } from "vitest";
import {
  API,
  DEFAULT_PASSWORD,
  ORIGIN,
  createAgent,
  csrfToken,
  newEmail,
  registerUser,
  resetDatabase,
} from "./helpers.js";

beforeEach(resetDatabase);

const credentials = () => ({
  email: newEmail(),
  password: DEFAULT_PASSWORD,
  fullName: "CSRF Tester",
});

describe("CSRF and origin protection", () => {
  it("rejects a mutation with no CSRF header", async () => {
    const agent = createAgent();
    await csrfToken(agent);

    const response = await agent
      .post(`${API}/auth/login`)
      .set("Origin", ORIGIN)
      .send(credentials());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects a CSRF header that does not match the cookie", async () => {
    const agent = createAgent();
    const cookieToken = await csrfToken(agent);

    const otherAgent = createAgent();
    const otherToken = await csrfToken(otherAgent);
    expect(otherToken).not.toBe(cookieToken);

    const response = await agent
      .post(`${API}/auth/login`)
      .set("Origin", ORIGIN)
      .set("X-CSRF-Token", otherToken)
      .send(credentials());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects a signed-looking token that was not issued by the server", async () => {
    const agent = createAgent();
    await csrfToken(agent);

    const forged = "attacker-nonce.attacker-signature";

    const response = await agent
      .post(`${API}/auth/login`)
      .set("Origin", ORIGIN)
      .set("X-CSRF-Token", forged)
      .send(credentials());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("CSRF_INVALID");
  });

  it("rejects a mutation from a foreign origin", async () => {
    const agent = createAgent();
    const token = await csrfToken(agent);

    const response = await agent
      .post(`${API}/auth/login`)
      .set("Origin", "https://evil.example")
      .set("X-CSRF-Token", token)
      .send(credentials());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("rejects a mutation with no Origin or Referer at all", async () => {
    const agent = createAgent();
    const token = await csrfToken(agent);

    const response = await agent
      .post(`${API}/auth/login`)
      .set("X-CSRF-Token", token)
      .send(credentials());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("accepts a Referer that matches the application origin", async () => {
    const agent = createAgent();
    const token = await csrfToken(agent);
    const user = credentials();
    await registerUser(agent, { ...user, csrf: token });

    const response = await agent
      .post(`${API}/auth/login`)
      .set("Referer", `${ORIGIN}/login`)
      .set("X-CSRF-Token", token)
      .send({ email: user.email, password: user.password });

    expect(response.status).toBe(200);
  });

  it("does not require CSRF for safe methods", async () => {
    const response = await createAgent().get(`${API}/auth/csrf`);
    expect(response.status).toBe(200);
    expect(typeof response.body.data.csrfToken).toBe("string");
  });
});
