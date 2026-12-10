import { beforeEach, describe, expect, it } from "vitest";
import { publicInvoiceResponseSchema } from "@payproof/shared";
import { prisma } from "../src/database/prisma.js";
import { resetDatabase, signedInUser } from "./helpers.js";
import {
  anonymousAgent,
  createBusinessFor,
  createInvoiceFor,
  linkWallet,
  newAccount,
} from "./phase-two-helpers.js";

beforeEach(resetDatabase);

const CUSTOMER_NAME = "Grace Hopper";
const CUSTOMER_EMAIL = "grace.hopper@example.com";
const PUBLIC_KEYS = [
  "amountBaseUnits",
  "chainId",
  "contentHash",
  "createdAt",
  "expiresAt",
  "issuer",
  "paidAt",
  "publicId",
  "recipientAddress",
  "status",
  "tokenDecimals",
  "tokenSymbol",
  "txHash",
].sort();

async function issueInvoice() {
  const { agent, credentials } = await signedInUser();
  const business = await createBusinessFor(agent, credentials.csrf, "Acme Studio");
  const wallet = await linkWallet(agent, credentials.csrf, business.id, newAccount());
  const invoice = await createInvoiceFor(agent, credentials.csrf, business.id, wallet.id, {
    customerName: CUSTOMER_NAME,
    customerEmail: CUSTOMER_EMAIL,
    description: "Private project details",
    amountBaseUnits: "9876543210",
  });
  return { agent, credentials, business, wallet, invoice };
}

describe("M5: public invoice verification", () => {
  it("returns only the allow-listed fields to an anonymous caller", async () => {
    const { business, wallet, invoice } = await issueInvoice();
    const anonymous = anonymousAgent();

    const response = await anonymous.get(`/api/v1/public/invoices/${invoice.publicId}`).expect(200);
    const data = response.body.data as Record<string, unknown>;

    expect(Object.keys(data).sort()).toEqual(PUBLIC_KEYS);
    expect(publicInvoiceResponseSchema.safeParse(data).success).toBe(true);
    expect(data).toMatchObject({
      publicId: invoice.publicId,
      status: "PENDING",
      amountBaseUnits: "9876543210",
      tokenSymbol: "tUSD8",
      tokenDecimals: 6,
      chainId: invoice.chainId,
      recipientAddress: wallet.addressChecksum,
      contentHash: invoice.contentHash,
      issuer: { businessName: business.name },
      paidAt: null,
      txHash: null,
    });

    const serialized = JSON.stringify(response.body);
    for (const secret of [
      CUSTOMER_NAME,
      CUSTOMER_EMAIL,
      "Private project details",
      invoice.id,
      wallet.id,
      business.id,
      "merchantWalletId",
      "createdByUserId",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("returns 404 for an unknown public identifier", async () => {
    const anonymous = anonymousAgent();
    const response = await anonymous.get(`/api/v1/public/invoices/${"a".repeat(43)}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("rejects a malformed public identifier", async () => {
    const anonymous = anonymousAgent();
    const response = await anonymous.get("/api/v1/public/invoices/short");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("still verifies a cancelled invoice without exposing private data", async () => {
    const { agent, credentials, business, invoice } = await issueInvoice();
    await agent
      .post(`/api/v1/businesses/${business.id}/invoices/${invoice.id}/cancel`)
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", credentials.csrf)
      .expect(200);

    const anonymous = anonymousAgent();
    const response = await anonymous.get(`/api/v1/public/invoices/${invoice.publicId}`).expect(200);

    expect(response.body.data.status).toBe("CANCELLED");
    expect(response.body.data.publicId).toBe(invoice.publicId);
    expect(JSON.stringify(response.body)).not.toContain(CUSTOMER_EMAIL);
  });

  it("keeps the original recipient payable after the wallet is revoked", async () => {
    const { agent, credentials, business, wallet, invoice } = await issueInvoice();

    await agent
      .delete(`/api/v1/businesses/${business.id}/wallets/${wallet.id}`)
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", credentials.csrf)
      .expect(200);

    const anonymous = anonymousAgent();
    const response = await anonymous.get(`/api/v1/public/invoices/${invoice.publicId}`).expect(200);
    expect(response.body.data.recipientAddress).toBe(wallet.addressChecksum);
    expect(response.body.data.status).toBe("PENDING");
  });

  it("keeps the invoice immutable apart from the status transition", async () => {
    const { invoice } = await issueInvoice();
    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });

    expect(stored.status).toBe("PENDING");
    expect(stored.paidAt).toBeNull();
    expect(stored.txHash).toBeNull();
    expect(stored.contentHash).toBe(invoice.contentHash);
    expect(stored.customerEmail).toBe(CUSTOMER_EMAIL);
  });
});
