import {
  businessIdParamSchema,
  createInvoiceSchema,
  createWalletChallengeSchema,
  publicInvoiceParamSchema,
  publicInvoiceResponseSchema,
  verifyWalletChallengeSchema,
} from "@payproof/shared";
import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ADDRESS = privateKeyToAccount(generatePrivateKey()).address;

describe("wallet challenge schema", () => {
  it("accepts a well-formed address and chain ID", () => {
    expect(
      createWalletChallengeSchema.safeParse({ address: ADDRESS, chainId: 44005 }).success,
    ).toBe(true);
  });

  it("rejects unknown fields", () => {
    const result = createWalletChallengeSchema.safeParse({
      address: ADDRESS,
      chainId: 44005,
      role: "OWNER",
    });
    expect(result.success).toBe(false);
  });

  it("rejects malformed addresses", () => {
    for (const address of ["", "0x123", "not-an-address", `${ADDRESS}00`]) {
      expect(createWalletChallengeSchema.safeParse({ address, chainId: 44005 }).success).toBe(
        false,
      );
    }
  });

  it("rejects non-integer chain IDs", () => {
    expect(createWalletChallengeSchema.safeParse({ address: ADDRESS, chainId: 1.5 }).success).toBe(
      false,
    );
  });
});

describe("verify schema", () => {
  const valid = {
    challengeId: "0b3c2f6e-1d4a-4f8b-9c0d-2e5a7b9c1d3e",
    message: "message",
    signature: `0x${"ab".repeat(65)}`,
  };

  it("accepts a UUID, message, and 65-byte signature", () => {
    expect(verifyWalletChallengeSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a non-UUID challenge ID and unknown fields", () => {
    expect(
      verifyWalletChallengeSchema.safeParse({ ...valid, challengeId: "nope", address: ADDRESS })
        .success,
    ).toBe(false);
  });

  it("rejects a non-hex or truncated signature", () => {
    expect(verifyWalletChallengeSchema.safeParse({ ...valid, signature: "0x1234" }).success).toBe(
      false,
    );
    expect(
      verifyWalletChallengeSchema.safeParse({ ...valid, signature: `0x${"zz".repeat(65)}` })
        .success,
    ).toBe(false);
  });
});

describe("invoice create schema", () => {
  const base = {
    merchantWalletId: "0b3c2f6e-1d4a-4f8b-9c0d-2e5a7b9c1d3e",
    description: "Consulting, November",
    amountBaseUnits: "125000000",
  };

  it("accepts a positive integer amount and leaves the expiry to the server default", () => {
    const parsed = createInvoiceSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.expiresInDays).toBeUndefined();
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
  ])("rejects a %s amount", (_label, amountBaseUnits) => {
    const result = createInvoiceSchema.safeParse({ ...base, amountBaseUnits });
    expect(result.success).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(createInvoiceSchema.safeParse({ ...base, status: "PAID", chainId: 1 }).success).toBe(
      false,
    );
  });

  it("normalises empty optional customer fields to null", () => {
    const parsed = createInvoiceSchema.safeParse({ ...base, customerName: "", customerEmail: "" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.customerName).toBeNull();
      expect(parsed.data.customerEmail).toBeNull();
    }
  });
});

describe("public invoice response schema", () => {
  const valid = {
    publicId: "a".repeat(43),
    status: "PENDING",
    amountBaseUnits: "125000000",
    tokenSymbol: "tUSD8",
    tokenDecimals: 6,
    chainId: 44005,
    recipientAddress: ADDRESS,
    contentHash: `sha256:${"a".repeat(64)}`,
    issuer: { businessName: "Acme Studio" },
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-02-01T00:00:00.000Z",
    paidAt: null,
    txHash: null,
  };

  it("accepts the allow-listed payload with a recipient address", () => {
    expect(publicInvoiceResponseSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a malformed recipient address", () => {
    for (const recipientAddress of ["", "0x1234", "not-an-address", `${ADDRESS}00`]) {
      expect(publicInvoiceResponseSchema.safeParse({ ...valid, recipientAddress }).success).toBe(
        false,
      );
    }
  });

  it("rejects a payload that omits the recipient address", () => {
    const { recipientAddress: _omitted, ...withoutRecipient } = valid;
    expect(publicInvoiceResponseSchema.safeParse(withoutRecipient).success).toBe(false);
  });
});

describe("route parameter schemas", () => {
  it("requires UUID business identifiers", () => {
    expect(businessIdParamSchema.safeParse({ businessId: "nope" }).success).toBe(false);
  });

  it("accepts only base64url public identifiers", () => {
    expect(publicInvoiceParamSchema.safeParse({ publicId: "a".repeat(43) }).success).toBe(true);
    expect(publicInvoiceParamSchema.safeParse({ publicId: "short" }).success).toBe(false);
    expect(publicInvoiceParamSchema.safeParse({ publicId: "x".repeat(43) + "/" }).success).toBe(
      false,
    );
  });
});
