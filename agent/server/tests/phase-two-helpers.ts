import { randomBytes } from "node:crypto";
import type { BusinessDto, InvoiceResponse, WalletResponse } from "@payproof/shared";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { prisma } from "../src/database/prisma.js";
import { createAgent, post, signedInUser, type Agent } from "./helpers.js";

/**
 * Shared fixtures for the Phase Two integration suites.
 *
 * Signing keys are generated per test run and never persisted: the tests only
 * need a throwaway secp256k1 account to produce real signatures for the local
 * SIWE verifier.
 */

export const TEST_CHAIN_ID = 44005;

export function newAccount() {
  return privateKeyToAccount(generatePrivateKey());
}

export async function createBusinessFor(
  agent: Agent,
  csrf: string,
  name = `Business ${randomBytes(4).toString("hex")}`,
): Promise<BusinessDto> {
  const response = await post(agent, csrf, "/businesses", { name });
  if (response.status !== 201) {
    throw new Error(
      `Business creation failed: ${response.status} ${JSON.stringify(response.body)}`,
    );
  }
  return response.body.data as BusinessDto;
}

export async function createChallenge(
  agent: Agent,
  csrf: string,
  businessId: string,
  address: string,
  chainId: number = TEST_CHAIN_ID,
) {
  return post(agent, csrf, `/businesses/${businessId}/wallets/challenges`, { address, chainId });
}

export async function linkWallet(
  agent: Agent,
  csrf: string,
  businessId: string,
  account: ReturnType<typeof newAccount>,
  chainId: number = TEST_CHAIN_ID,
): Promise<WalletResponse> {
  const challenge = await createChallenge(agent, csrf, businessId, account.address, chainId);
  if (challenge.status !== 201) {
    throw new Error(`Challenge failed: ${challenge.status} ${JSON.stringify(challenge.body)}`);
  }

  const { challengeId, message } = challenge.body.data as {
    challengeId: string;
    message: string;
  };
  const signature = await account.signMessage({ message });

  const verified = await post(agent, csrf, `/businesses/${businessId}/wallets/verify`, {
    challengeId,
    message,
    signature,
  });
  if (verified.status !== 201) {
    throw new Error(`Verify failed: ${verified.status} ${JSON.stringify(verified.body)}`);
  }
  return verified.body.data as WalletResponse;
}

/**
 * Registers a fresh user and attaches them to an existing business with the
 * given role. Phase One exposes no invitation endpoint, so the membership row
 * is inserted directly — exactly what an invite acceptance would write.
 */
export async function addMember(
  businessId: string,
  role: "OWNER" | "ADMIN" | "MEMBER",
): Promise<{ agent: Agent; csrf: string; userId: string; email: string }> {
  const { agent, credentials } = await signedInUser();
  const user = await prisma.user.findUniqueOrThrow({
    where: { email: credentials.email },
    select: { id: true },
  });

  await prisma.businessMember.create({
    data: { businessId, userId: user.id, role },
  });

  return { agent, csrf: credentials.csrf, userId: user.id, email: credentials.email };
}

/** Creates an invoice through the API and returns the response body. */
export async function createInvoiceFor(
  agent: Agent,
  csrf: string,
  businessId: string,
  merchantWalletId: string,
  overrides: Record<string, unknown> = {},
): Promise<InvoiceResponse> {
  const response = await post(agent, csrf, `/businesses/${businessId}/invoices`, {
    merchantWalletId,
    description: "Consulting services for November",
    amountBaseUnits: "125000000",
    customerName: "Ada Lovelace",
    customerEmail: "ada@example.com",
    ...overrides,
  });
  if (response.status !== 201) {
    throw new Error(`Invoice creation failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.data as InvoiceResponse;
}

/** Unauthenticated agent (no session cookies) for public-endpoint tests. */
export function anonymousAgent(): Agent {
  return createAgent();
}
