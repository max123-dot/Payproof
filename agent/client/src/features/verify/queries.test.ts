import { describe, expect, it } from "vitest";
import { PAYMENT_POLL_INTERVAL_MS, publicInvoiceRefetchInterval } from "./queries";

describe("public invoice polling", () => {
  it("does not poll before a payment is submitted", () => {
    expect(publicInvoiceRefetchInterval(false, "PENDING")).toBe(false);
  });

  it("polls while the backend still reports PENDING", () => {
    expect(publicInvoiceRefetchInterval(true, "PENDING")).toBe(PAYMENT_POLL_INTERVAL_MS);
  });

  it.each(["PAID", "EXPIRED", "CANCELLED"] as const)(
    "stops polling when the backend reports %s",
    (status) => {
      expect(publicInvoiceRefetchInterval(true, status)).toBe(false);
    },
  );
});
