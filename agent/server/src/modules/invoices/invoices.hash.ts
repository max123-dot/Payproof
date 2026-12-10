import { createHash } from "node:crypto";

/**
 * Invoice integrity hashing: RFC 8785 (JSON Canonicalization Scheme) over the
 * immutable invoice fields, then SHA-256.
 *
 * The hash proves a displayed or stored record matches the value that was
 * issued. It does **not** prove who issued it: issuer signatures are explicitly
 * out of Phase Two scope and would require a key-custody review.
 */

export const INVOICE_HASH_VERSION = 1;

type CanonicalValue =
  string | number | boolean | null | CanonicalValue[] | { [key: string]: CanonicalValue };

/**
 * RFC 8785 subset. Every number in an invoice payload is an integer, and floats
 * are rejected outright rather than serialized with an implementation-defined
 * representation — the scheme must be reproducible across languages.
 */
export function canonicalize(value: CanonicalValue): string {
  if (value === null) return "null";

  switch (typeof value) {
    case "string":
      return JSON.stringify(value);
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isSafeInteger(value)) {
        throw new TypeError("Canonical JSON only supports safe integers and strings.");
      }
      return String(value);
    case "object": {
      if (Array.isArray(value)) {
        return `[${value.map((entry) => canonicalize(entry)).join(",")}]`;
      }
      // Default `sort` compares UTF-16 code units, which is what RFC 8785
      // requires for object key ordering.
      const keys = Object.keys(value).sort();
      const pairs = keys.map((key) => {
        const entry = (value as Record<string, CanonicalValue>)[key];
        return `${JSON.stringify(key)}:${canonicalize(entry ?? null)}`;
      });
      return `{${pairs.join(",")}}`;
    }
    default:
      throw new TypeError("Unsupported value in canonical JSON.");
  }
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export interface InvoiceHashFields {
  businessId: string;
  publicId: string;
  merchantWalletId: string;
  description: string;
  customerName: string | null;
  customerEmail: string | null;
  chainId: number;
  tokenAddress: string | null;
  tokenSymbol: string;
  tokenDecimals: number;
  amountBaseUnits: string;
  expiresAt: Date | string;
}

/**
 * The exact payload covered by the hash. Field order in the object is
 * irrelevant because canonicalization sorts keys, but the field *set* is part
 * of the contract: adding a field requires a new `hashVersion`.
 */
export function invoiceHashPayload(fields: InvoiceHashFields): CanonicalValue {
  return {
    type: "payproof.invoice",
    hashVersion: INVOICE_HASH_VERSION,
    businessId: fields.businessId,
    publicId: fields.publicId,
    merchantWalletId: fields.merchantWalletId,
    description: fields.description,
    customerName: fields.customerName,
    customerEmail: fields.customerEmail,
    chainId: fields.chainId,
    tokenAddress: fields.tokenAddress,
    tokenSymbol: fields.tokenSymbol,
    tokenDecimals: fields.tokenDecimals,
    amountBaseUnits: fields.amountBaseUnits,
    expiresAt: fields.expiresAt instanceof Date ? fields.expiresAt.toISOString() : fields.expiresAt,
  };
}

/** Returns `sha256:<hex>` so the algorithm is visible in the stored value. */
export function computeInvoiceContentHash(fields: InvoiceHashFields): string {
  return `sha256:${sha256Hex(canonicalize(invoiceHashPayload(fields)))}`;
}
