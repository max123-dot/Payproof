import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/database/prisma.js";
import {
  assertInvoiceContentUnchanged,
  createInvoice,
  IMMUTABLE_INVOICE_FIELDS,
} from "../src/modules/invoices/invoices.service.js";
import { computeInvoiceContentHash } from "../src/modules/invoices/invoices.hash.js";
import { createAgent, del, patch, post, resetDatabase, signedInUser } from "./helpers.js";
import {
  TEST_CHAIN_ID,
  addMember,
  createBusinessFor,
  createInvoiceFor,
  linkWallet,
  newAccount,
} from "./phase-two-helpers.js";

beforeEach(resetDatabase);

async function setup() {
  const { agent, credentials } = await signedInUser();
  const business = await createBusinessFor(agent, credentials.csrf);
  const account = newAccount();
  const wallet = await linkWallet(agent, credentials.csrf, business.id, account);
  return { agent, credentials, business, account, wallet };
}

describe("M4: invoice creation", () => {
  it("creates a PENDING invoice with frozen content and a content hash", async () => {
    const { agent, credentials, business, wallet } = await setup();

    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
      customerEmail: "ADA@Example.COM",
    });

    expect(invoice).toMatchObject({
      status: "PENDING",
      description: "Consulting services for November",
      customerName: "Ada Lovelace",
      customerEmail: "ada@example.com",
      amountBaseUnits: "125000000",
      chainId: TEST_CHAIN_ID,
      tokenAddress: "0x456569838f1d43009A91ebA4263147Afd7233483",
      tokenSymbol: "tUSD8",
      tokenDecimals: 6,
      hashVersion: 1,
      txHash: null,
      paidAt: null,
      confirmations: 0,
    });
    expect(invoice.contentHash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(invoice.publicId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(invoice.verificationUrl).toBe(`http://localhost:5173/verify/${invoice.publicId}`);

    const created = new Date(invoice.createdAt).getTime();
    const expires = new Date(invoice.expiresAt).getTime();
    // `createdAt` comes from the database clock a few milliseconds after the
    // JS-computed expiry, so allow a small tolerance rather than exact ms.
    expect(expires - created).toBeGreaterThan(30 * 24 * 60 * 60 * 1_000 - 5_000);
    expect(expires - created).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1_000);

    const events = await prisma.invoiceEvent.findMany({ where: { invoiceId: invoice.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "CREATED", actorType: "USER" });
  });

  it("computes a reproducible hash over the immutable fields", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    const recomputed = computeInvoiceContentHash({
      businessId: row.businessId,
      publicId: row.publicId,
      merchantWalletId: row.merchantWalletId,
      description: row.description,
      customerName: row.customerName,
      customerEmail: row.customerEmail,
      chainId: row.chainId,
      tokenAddress: row.tokenAddress,
      tokenSymbol: row.tokenSymbol,
      tokenDecimals: row.tokenDecimals,
      amountBaseUnits: row.amountBaseUnits,
      expiresAt: row.expiresAt,
    });

    expect(recomputed).toBe(invoice.contentHash);
  });

  it.each([
    ["zero", "0"],
    ["negative", "-1"],
    ["decimal", "1.5"],
    ["exponent", "1e8"],
    ["non-numeric", "abc"],
    ["leading zero", "0123"],
    ["plus sign", "+1"],
    ["too long", "9".repeat(79)],
  ])("rejects a %s amount", async (_label, amountBaseUnits) => {
    const { agent, credentials, business, wallet } = await setup();

    const response = await post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, {
      merchantWalletId: wallet.id,
      description: "Consulting services",
      amountBaseUnits,
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(await prisma.invoice.count()).toBe(0);
  });

  it.each([
    ["zero", 0],
    ["negative", -5],
  ])("rejects an expiry of %s days", async (_label, expiresInDays) => {
    const { agent, credentials, business, wallet } = await setup();

    const response = await post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, {
      merchantWalletId: wallet.id,
      description: "Consulting services",
      amountBaseUnits: "1000",
      expiresInDays,
    });

    expect(response.status).toBe(422);
    expect(await prisma.invoice.count()).toBe(0);
  });

  it("cannot set status or payment fields from the request", async () => {
    const { agent, credentials, business, wallet } = await setup();

    for (const extra of [
      { status: "PAID" },
      { paidAt: new Date().toISOString() },
      { txHash: `0x${"11".repeat(32)}` },
      { chainId: 1 },
    ]) {
      const response = await post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, {
        merchantWalletId: wallet.id,
        description: "Consulting services",
        amountBaseUnits: "1000",
        ...extra,
      });
      expect(response.status).toBe(422);
    }

    expect(await prisma.invoice.count()).toBe(0);
  });

  it("returns 404 for a wallet that belongs to another business", async () => {
    const { agent, credentials, business } = await setup();
    const otherBusiness = await createBusinessFor(agent, credentials.csrf, "Other Co");
    const foreign = await linkWallet(agent, credentials.csrf, otherBusiness.id, newAccount());

    const response = await post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, {
      merchantWalletId: foreign.id,
      description: "Consulting services",
      amountBaseUnits: "1000",
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("rejects a revoked merchant wallet", async () => {
    const { agent, credentials, business, wallet } = await setup();
    await del(agent, credentials.csrf, `/businesses/${business.id}/wallets/${wallet.id}`).expect(
      200,
    );

    const response = await post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, {
      merchantWalletId: wallet.id,
      description: "Consulting services",
      amountBaseUnits: "1000",
    });

    expect(response.status).toBe(422);
    expect(response.body.error.details[0].field).toBe("merchantWalletId");
  });

  it("returns 404 for a non-member and 403 for a MEMBER", async () => {
    const { business, wallet } = await setup();

    const outsider = await signedInUser();
    const outsiderResponse = await post(
      outsider.agent,
      outsider.credentials.csrf,
      `/businesses/${business.id}/invoices`,
      {
        merchantWalletId: wallet.id,
        description: "Consulting services",
        amountBaseUnits: "1000",
      },
    );
    expect(outsiderResponse.status).toBe(404);

    const member = await addMember(business.id, "MEMBER");
    const denied = await post(member.agent, member.csrf, `/businesses/${business.id}/invoices`, {
      merchantWalletId: wallet.id,
      description: "Consulting services",
      amountBaseUnits: "1000",
    });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");
  });
});

describe("M4: invoice reads and lifecycle", () => {
  it("lists invoices scoped to the business and filters by status", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const pending = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
      description: "Pending invoice",
    });
    await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
      description: "Cancelled invoice",
      amountBaseUnits: "125000001",
    });

    const list = await agent.get(`/api/v1/businesses/${business.id}/invoices`).expect(200);
    expect(list.body.meta.total).toBe(2);
    expect(list.body.data).toHaveLength(2);

    const cancelledTarget = (list.body.data as Array<{ id: string; description: string }>).find(
      (invoice) => invoice.description === "Cancelled invoice",
    );
    await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/invoices/${cancelledTarget?.id}/cancel`,
    ).expect(200);

    const filtered = await agent
      .get(`/api/v1/businesses/${business.id}/invoices?status=CANCELLED`)
      .expect(200);
    expect(filtered.body.meta.total).toBe(1);
    expect(filtered.body.data[0].id).toBe(cancelledTarget?.id);

    const pendingOnly = await agent
      .get(`/api/v1/businesses/${business.id}/invoices?status=PENDING`)
      .expect(200);
    expect(pendingOnly.body.meta.total).toBe(1);
    expect(pendingOnly.body.data[0].id).toBe(pending.id);
  });

  it("returns a single invoice with its append-only event trail", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);
    await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/invoices/${invoice.id}/cancel`,
    ).expect(200);

    const response = await agent
      .get(`/api/v1/businesses/${business.id}/invoices/${invoice.id}`)
      .expect(200);

    expect(response.body.data.id).toBe(invoice.id);
    expect(response.body.data.status).toBe("CANCELLED");
    expect(
      (response.body.data.events as Array<{ type: string }>).map((event) => event.type),
    ).toEqual(["CREATED", "CANCELLED"]);
  });

  it("returns 404 for a cross-business invoice read", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const otherBusiness = await createBusinessFor(agent, credentials.csrf, "Other Co");
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const response = await agent.get(
      `/api/v1/businesses/${otherBusiness.id}/invoices/${invoice.id}`,
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("returns 404 for a non-member invoice read", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const outsider = await signedInUser();
    const response = await outsider.agent.get(
      `/api/v1/businesses/${business.id}/invoices/${invoice.id}`,
    );

    expect(response.status).toBe(404);
  });

  it("cancels a PENDING invoice once and refuses a second cancel", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const cancelled = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/invoices/${invoice.id}/cancel`,
    ).expect(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");

    const again = await post(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/invoices/${invoice.id}/cancel`,
    );
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("INVOICE_INVALID_STATE");

    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("CANCELLED");
    expect(stored.amountBaseUnits).toBe(invoice.amountBaseUnits);
    expect(stored.contentHash).toBe(invoice.contentHash);

    const events = await prisma.invoiceEvent.findMany({ where: { invoiceId: invoice.id } });
    expect(events.map((event) => event.type).sort()).toEqual(["CANCELLED", "CREATED"]);
  });

  it("has no route that edits invoice content", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const response = await patch(
      agent,
      credentials.csrf,
      `/businesses/${business.id}/invoices/${invoice.id}`,
      { description: "Edited content", amountBaseUnits: "1" },
    );

    expect(response.status).toBe(404);
  });

  it("rejects any content patch at the service boundary", () => {
    const current = {
      description: "Original",
      amountBaseUnits: "1000",
      status: "PENDING",
    };

    expect(() => assertInvoiceContentUnchanged(current, { description: "Edited" })).toThrow(
      /immutable/i,
    );
    expect(() => assertInvoiceContentUnchanged(current, { amountBaseUnits: "2000" })).toThrow(
      /immutable/i,
    );
    expect(() => assertInvoiceContentUnchanged(current, { status: "CANCELLED" })).not.toThrow();
    expect(() => assertInvoiceContentUnchanged(current, { description: "Original" })).not.toThrow();

    // Every field in the frozen list is covered by the guard.
    expect(IMMUTABLE_INVOICE_FIELDS).toContain("description");
    expect(IMMUTABLE_INVOICE_FIELDS).toContain("amountBaseUnits");
  });

  it("rejects a duplicate publicId at the database level", async () => {
    const { agent, credentials, business, wallet } = await setup();
    const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });

    await expect(
      prisma.invoice.create({
        data: {
          publicId: row.publicId,
          businessId: row.businessId,
          merchantWalletId: row.merchantWalletId,
          merchantAddressLower: row.merchantAddressLower,
          createdByUserId: row.createdByUserId,
          description: row.description,
          customerName: row.customerName,
          customerEmail: row.customerEmail,
          chainId: row.chainId,
          tokenAddress: row.tokenAddress,
          tokenSymbol: row.tokenSymbol,
          tokenDecimals: row.tokenDecimals,
          amountBaseUnits: row.amountBaseUnits,
          status: "PENDING",
          expiresAt: row.expiresAt,
          contentHash: row.contentHash,
          hashVersion: row.hashVersion,
        },
      }),
    ).rejects.toThrow();

    expect(await prisma.invoice.count()).toBe(1);
  });

  it("rejects a second simultaneously payable invoice with the same payment key", async () => {
    const { agent, credentials, business, wallet } = await setup();
    await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id);

    const duplicate = await post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, {
      merchantWalletId: wallet.id,
      description: "A second invoice the watcher could not tell apart",
      amountBaseUnits: "125000000",
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("INVOICE_DUPLICATE_PAYMENT");

    // A different amount is a distinct on-chain payment, so it is allowed.
    await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
      amountBaseUnits: "125000001",
    });
    expect(await prisma.invoice.count()).toBe(2);
  });

  it("enforces the payable-key rule under concurrent creation", async () => {
    const { agent, credentials, business, wallet } = await setup();

    const body = {
      merchantWalletId: wallet.id,
      description: "Concurrent invoice",
      amountBaseUnits: "777000000",
    };
    const responses = await Promise.all([
      post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, body),
      post(agent, credentials.csrf, `/businesses/${business.id}/invoices`, body),
    ]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(responses.find((response) => response.status === 409)?.body.error.code).toBe(
      "INVOICE_DUPLICATE_PAYMENT",
    );
    expect(await prisma.invoice.count({ where: { status: "PENDING" } })).toBe(1);
  });

  it("rejects unauthenticated invoice access", async () => {
    const { business } = await setup();
    const anonymous = createAgent();

    const response = await anonymous.get(`/api/v1/businesses/${business.id}/invoices`);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("exposes createInvoice as the only issue path and sets PENDING directly", async () => {
    const { credentials, business, wallet } = await setup();
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: credentials.email },
      select: { id: true },
    });

    const invoice = await createInvoice(user.id, business.id, {
      merchantWalletId: wallet.id,
      description: "Service call",
      amountBaseUnits: "42",
      customerName: null,
      customerEmail: null,
      expiresInDays: 1,
    });

    expect(invoice.status).toBe("PENDING");
    expect(invoice.amountBaseUnits).toBe("42");
  });
});
