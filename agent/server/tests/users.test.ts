import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { API, patch, resetDatabase, signedInUser } from "./helpers.js";

beforeEach(resetDatabase);

describe("users", () => {
  it("returns the authenticated user", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await agent.get(`${API}/users/me`);

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe(credentials.email);
    expect(response.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("updates the full name", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await patch(agent, credentials.csrf, "/users/me", {
      fullName: "Ada Lovelace Okafor",
    });

    expect(response.status).toBe(200);
    expect(response.body.data.user.fullName).toBe("Ada Lovelace Okafor");

    const me = await agent.get(`${API}/users/me`);
    expect(me.body.data.user.fullName).toBe("Ada Lovelace Okafor");
  });

  it("rejects a too-short name and unknown fields", async () => {
    const { agent, credentials } = await signedInUser();

    const short = await patch(agent, credentials.csrf, "/users/me", { fullName: "A" });
    expect(short.status).toBe(422);

    const unknown = await patch(agent, credentials.csrf, "/users/me", {
      fullName: "Ada Okafor",
      role: "OWNER",
    });
    expect(unknown.status).toBe(422);
  });

  it("requires authentication", async () => {
    const response = await request(createApp()).get(`${API}/users/me`);
    expect(response.status).toBe(401);
  });

  it("revokes an individual session", async () => {
    const { agent, credentials } = await signedInUser();

    const sessions = await agent.get(`${API}/auth/sessions`);
    const sessionId = sessions.body.data[0].id as string;

    const revoked = await agent
      .delete(`${API}/auth/sessions/${sessionId}`)
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", credentials.csrf);

    expect(revoked.status).toBe(200);
    expect(revoked.body.data.currentRevoked).toBe(true);
    expect((await agent.get(`${API}/auth/me`)).status).toBe(401);
  });

  it("returns 404 for a session id that is not yours", async () => {
    const { agent, credentials } = await signedInUser();

    const response = await agent
      .delete(`${API}/auth/sessions/00000000-0000-4000-8000-000000000000`)
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", credentials.csrf);

    expect(response.status).toBe(404);
  });
});
