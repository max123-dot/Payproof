import { describe, expect, it } from "vitest";
import { invoiceFormSchema, toInvoicePayload } from "./form-schemas";

const VALID = {
  merchantWalletId: "11111111-1111-4111-8111-111111111111",
  description: "Consulting services",
  amountBaseUnits: "125000000",
  customerName: "",
  customerEmail: "",
  expiresInDays: "",
};

describe("invoice form schema", () => {
  it("accepts a positive whole base-unit amount", () => {
    expect(invoiceFormSchema.safeParse(VALID).success).toBe(true);
  });

  it.each([
    ["zero", "0"],
    ["negative", "-1"],
    ["decimal", "1.5"],
    ["exponent", "1e8"],
    ["leading zero", "0123"],
    ["plus sign", "+1"],
    ["empty", ""],
  ])("rejects a %s amount", (_label, amountBaseUnits) => {
    const result = invoiceFormSchema.safeParse({ ...VALID, amountBaseUnits });
    expect(result.success).toBe(false);
  });

  it("omits the optional expiry and maps empty customer fields to null", () => {
    expect(toInvoicePayload(VALID)).toEqual({
      merchantWalletId: VALID.merchantWalletId,
      description: "Consulting services",
      amountBaseUnits: "125000000",
      customerName: null,
      customerEmail: null,
    });
  });

  it("converts a valid expiry to a number", () => {
    expect(toInvoicePayload({ ...VALID, expiresInDays: "14" })).toMatchObject({
      expiresInDays: 14,
    });
  });

  it.each(["0", "366", "1.5", "abc"])("rejects an invalid expiry %s", (expiresInDays) => {
    expect(invoiceFormSchema.safeParse({ ...VALID, expiresInDays }).success).toBe(false);
  });
});
