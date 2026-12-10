import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/database/prisma.js";
import { del, createAgent, csrfToken, post, resetDatabase, signedInUser } from "./helpers.js";
import {
  TEST_CHAIN_ID,
  addMember,
  createBusinessFor,
  createChallenge,
  linkWallet,
  newAccount,
} from "./phase-two-helpers.js";

beforeEach(resetDatabase);

const NONCE_LINE = /^Nonce: ([A-Za-z0-9_-]{16,128})$/m;

function nonceFrom(message: string): string {
  const match = NONCE_LINE.exec(message);
  if (!match?.[1]) throw new Error("SIWE message has no nonce line");
  return match[1];
}

describe("M2: wallet challenge issuance", () => {
  it("issues a SIWE challenge bound to business, chain, and address", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const response = await createChallenge(agent, credentials.csrf, business.id, account.address);

    expect(response.status).toBe(201);
    const { challengeId, message, expiresAt } = response.body.data as {
      challengeId: string;
      message: string;
      expiresAt: string;
    };

    expect(message).toContain(account.address);
    expect(message).toContain(`Chain ID: ${TEST_CHAIN_ID}`);
    expect(message).toContain(`urn:payproof:business:${business.id}`);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(new Date(expiresAt).getTime()).toBeLessThanOrEqual(Date.now() + 5 * 60 * 1_000 + 5_000);
    expect(challengeId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("persists only the SHA-256 digest of the nonce, never the nonce itself", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const response = await createChallenge(agent, credentials.csrf, business.id, account.address);
    const { challengeId, message } = response.body.data as { challengeId: string; message: string };
    const nonce = nonceFrom(message);

    const record = await prisma.walletChallenge.findUniqueOrThrow({ where: { id: challengeId } });

    expect(record.nonceHash).toBe(createHash("sha256").update(nonce).digest("hex"));
    expect(record.nonceHash).not.toContain(nonce);
    expect(record.usedAt).toBeNull();
    expect(record.walletId).toBeNull();
    expect(record.addressLower).toBe(account.address.toLowerCase());
  });

  it("rejects a chain that is not in the allowed list", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const response = await createChallenge(
      agent,
      credentials.csrf,
      business.id,
      account.address,
      1,
    );

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details[0].field).toBe("chainId");
  });

  it("rejects a mixed-case address with an invalid checksum", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    // Valid EIP-55 example with one letter's case flipped, so the checksum fails.
    const broken = "0x52908400098527886e0F7030069857D2E4169EE7";

    const response = await createChallenge(agent, credentials.csrf, business.id, broken);

    expect(response.status).toBe(422);
    expect(response.body.error.details[0].field).toBe("address");
  });
});

describe("M2: wallet verification", () => {
  it("links the wallet when the challenge address signs the issued message", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const wallet = await linkWallet(agent, credentials.csrf, business.id, account);

    expect(wallet).toMatchObject({
      addressChecksum: account.address,
      chainId: TEST_CHAIN_ID,
      status: "ACTIVE",
      revokedAt: null,
    });
    expect(wallet.id).toMatch(/^[0-9a-f-]{36}$/);

    const stored = await prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
    expect(stored.businessId).toBe(business.id);
    expect(stored.addressLower).toBe(account.address.toLowerCase());

    const challenges = await prisma.walletChallenge.findMany({
      where: { businessId: business.id },
    });
    expect(challenges).toHaveLength(1);
    expect(challenges[0]?.usedAt).not.toBeNull();
    expect(challenges[0]?.walletId).toBe(wallet.id);
  });

  it("rejects a signature produced by a different address", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const declared = newAccount();
    const attacker = newAccount();

    const challenge = await createChallenge(agent, credentials.csrf, business.id, declared.address);
    const { challengeId, message } = challenge.body.data as {
      challengeId: string;
      message: string;
    };
    const signature = await attacker.signMessage({ message });

    const response = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/verify`,
      {
        challengeId,
        message,
        signature,
      },
    );

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details[0].field).toBe("signature");
    expect(await prisma.wallet.count()).toBe(0);

    const stored = await prisma.walletChallenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(stored.usedAt).toBeNull();
  });

  it("rejects a tampered message even when the signature is valid for it", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const challenge = await createChallenge(agent, credentials.csrf, business.id, account.address);
    const { challengeId, message } = challenge.body.data as {
      challengeId: string;
      message: string;
    };
    const tampered = message.replace(`Chain ID: ${TEST_CHAIN_ID}`, "Chain ID: 1");
    const signature = await account.signMessage({ message: tampered });

    const response = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/verify`,
      {
        challengeId,
        message: tampered,
        signature,
      },
    );

    expect(response.status).toBe(422);
    expect(response.body.error.details[0].field).toBe("message");
    expect(await prisma.wallet.count()).toBe(0);
  });

  it("rejects a client-supplied address field outright", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();
    const challenge = await createChallenge(agent, credentials.csrf, business.id, account.address);
    const { challengeId, message } = challenge.body.data as {
      challengeId: string;
      message: string;
    };
    const signature = await account.signMessage({ message });

    const response = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/verify`,
      {
        challengeId,
        message,
        signature,
        address: account.address,
      },
    );

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a replayed challenge with 409", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const challenge = await createChallenge(agent, credentials.csrf, business.id, account.address);
    const { challengeId, message } = challenge.body.data as {
      challengeId: string;
      message: string;
    };
    const signature = await account.signMessage({ message });

    await post(agent, credentials.csrf, `/businesses/${business.id}/wallets/verify`, {
      challengeId,
      message,
      signature,
    }).expect(201);

    const replay = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/verify`,
      { challengeId, message, signature },
    );

    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("WALLET_CHALLENGE_USED");
    expect(await prisma.wallet.count()).toBe(1);
  });

  it("rejects an expired challenge", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const challenge = await createChallenge(agent, credentials.csrf, business.id, account.address);
    const { challengeId, message } = challenge.body.data as {
      challengeId: string;
      message: string;
    };
    const signature = await account.signMessage({ message });

    await prisma.walletChallenge.update({
      where: { id: challengeId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const response = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/verify`,
      {
        challengeId,
        message,
        signature,
      },
    );

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("WALLET_CHALLENGE_EXPIRED");
    expect(await prisma.wallet.count()).toBe(0);
  });

  it("returns 404 when another member of the same business replays the challenge", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const challenge = await createChallenge(agent, credentials.csrf, business.id, account.address);
    const { challengeId, message } = challenge.body.data as {
      challengeId: string;
      message: string;
    };
    const signature = await account.signMessage({ message });

    const other = await addMember(business.id, "ADMIN");

    const response = await post(
      other.agent,
      other.csrf,
      `/businesses/${business.id}/wallets/verify`,
      {
        challengeId,
        message,
        signature,
      },
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(await prisma.wallet.count()).toBe(0);
  });

  it("allows exactly one active link per (chainId, address) across businesses", async () => {
    const { agent, credentials } = await signedInUser();
    const first = await createBusinessFor(agent, credentials.csrf, "First Co");
    const second = await createBusinessFor(agent, credentials.csrf, "Second Co");
    const account = newAccount();

    await linkWallet(agent, credentials.csrf, first.id, account);

    const duplicate = await createChallenge(agent, credentials.csrf, second.id, account.address);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("WALLET_ALREADY_LINKED");
    expect(await prisma.wallet.count()).toBe(1);
  });

  it("permits relinking the same address after the previous link is revoked", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const account = newAccount();

    const first = await linkWallet(agent, credentials.csrf, business.id, account);
    await del(agent, credentials.csrf, `/businesses/${business.id}/wallets/${first.id}`).expect(
      200,
    );

    const second = await linkWallet(agent, credentials.csrf, business.id, account);

    expect(second.id).not.toBe(first.id);
    const rows = await prisma.wallet.findMany({ where: { businessId: business.id } });
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(1);
  });

  it("rejects an unauthenticated verify", async () => {
    const anonymous = createAgent();
    const csrf = await csrfToken(anonymous);
    const response = await post(
      anonymous,
      csrf,
      "/businesses/00000000-0000-4000-8000-000000000000/wallets/verify",
    );
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("M3: wallet list and revoke", () => {
  it("lists active and revoked wallets for members", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const first = newAccount();
    const second = newAccount();

    const walletA = await linkWallet(agent, credentials.csrf, business.id, first);
    await linkWallet(agent, credentials.csrf, business.id, second);
    await del(agent, credentials.csrf, `/businesses/${business.id}/wallets/${walletA.id}`).expect(
      200,
    );

    const response = await agent.get(`/api/v1/businesses/${business.id}/wallets`).expect(200);

    expect(response.body.meta.total).toBe(2);
    const byId = new Map(
      (response.body.data as Array<{ id: string; status: string }>).map((wallet) => [
        wallet.id,
        wallet.status,
      ]),
    );
    expect(byId.get(walletA.id)).toBe("REVOKED");
    expect([...byId.values()].filter((status) => status === "ACTIVE")).toHaveLength(1);
  });

  it("revokes softly and is idempotent", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const wallet = await linkWallet(agent, credentials.csrf, business.id, newAccount());

    const first = await del(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/${wallet.id}`,
    ).expect(200);
    expect(first.body.data.status).toBe("REVOKED");
    expect(first.body.data.revokedAt).toBeTruthy();

    const second = await del(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/wallets/${wallet.id}`,
    ).expect(200);
    expect(second.body.data.revokedAt).toBe(first.body.data.revokedAt);

    const stored = await prisma.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
    expect(stored.revokedAt).not.toBeNull();
  });

  it("returns 404 for a non-member and 403 for a MEMBER", async () => {
    const { agent, credentials } = await signedInUser();
    const business = await createBusinessFor(agent, credentials.csrf);
    const wallet = await linkWallet(agent, credentials.csrf, business.id, newAccount());

    const outsider = await signedInUser();
    const outsiderList = await outsider.agent.get(`/api/v1/businesses/${business.id}/wallets`);
    expect(outsiderList.status).toBe(404);

    const member = await addMember(business.id, "MEMBER");
    const deniedRevoke = await del(
      member.agent,
      member.csrf,
      `/businesses/${business.id}/wallets/${wallet.id}`,
    );
    expect(deniedRevoke.status).toBe(403);
    expect(deniedRevoke.body.error.code).toBe("FORBIDDEN");

    const deniedChallenge = await createChallenge(
      member.agent,
      member.csrf,
      business.id,
      newAccount().address,
    );
    expect(deniedChallenge.status).toBe(403);
  });

  it("returns 404 when revoking a wallet through another business", async () => {
    const { agent, credentials } = await signedInUser();
    const owner = await createBusinessFor(agent, credentials.csrf, "Owner Co");
    const other = await createBusinessFor(agent, credentials.csrf, "Other Co");
    const wallet = await linkWallet(agent, credentials.csrf, owner.id, newAccount());

    const response = await del(
      agent,
      credentials.csrf,
      `/businesses/${other.id}/wallets/${wallet.id}`,
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });
});
