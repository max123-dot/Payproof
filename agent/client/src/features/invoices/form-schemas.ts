import { z } from "zod";

/**
 * Amounts are entered in the token's smallest unit, exactly like the API
 * contract. Rejecting zero, signs, decimals, exponents, and leading zeros here
 * gives immediate feedback; the server enforces the same rule authoritatively.
 */
const baseUnits = z
  .string()
  .trim()
  .regex(
    /^[1-9][0-9]*$/,
    "Enter a positive whole number of base units (no zero, sign, decimal point, or exponent)",
  );

const optionalEmail = z.union([
  z.literal(""),
  z.email("Enter a valid customer email address").max(254, "Email must be 254 characters or fewer"),
]);

export const invoiceFormSchema = z.object({
  merchantWalletId: z.string().min(1, "Select a wallet"),
  description: z
    .string()
    .trim()
    .min(3, "Description must be at least 3 characters")
    .max(500, "Description must be 500 characters or fewer"),
  amountBaseUnits: baseUnits,
  customerName: z.string().trim().max(120, "Customer name is too long"),
  customerEmail: optionalEmail,
  expiresInDays: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" || (/^[0-9]+$/.test(value) && Number(value) >= 1 && Number(value) <= 365),
      "Expiry must be a whole number of days between 1 and 365",
    ),
});

export type InvoiceFormValues = z.infer<typeof invoiceFormSchema>;

export function toInvoicePayload(values: InvoiceFormValues) {
  return {
    merchantWalletId: values.merchantWalletId,
    description: values.description,
    amountBaseUnits: values.amountBaseUnits,
    customerName: values.customerName === "" ? null : values.customerName,
    customerEmail: values.customerEmail === "" ? null : values.customerEmail,
    ...(values.expiresInDays === "" ? {} : { expiresInDays: Number(values.expiresInDays) }),
  };
}
