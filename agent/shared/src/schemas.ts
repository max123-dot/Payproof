import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email must be 254 characters or fewer")
  .email("Enter a valid email address");

const password = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(128, "Password must be 128 characters or fewer");

const fullName = z
  .string()
  .trim()
  .min(2, "Full name must be at least 2 characters")
  .max(120, "Full name must be 120 characters or fewer");

export const registerSchema = z.strictObject({
  email,
  password,
  fullName,
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, "Password is required").max(128),
});

export const forgotPasswordSchema = z.strictObject({ email });

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(32, "Reset token is invalid").max(256),
  password,
});

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: password,
});

export const updateUserSchema = z.strictObject({
  fullName,
});

const businessName = z
  .string()
  .trim()
  .min(2, "Business name must be at least 2 characters")
  .max(120, "Business name must be 120 characters or fewer");

const description = z.string().trim().max(1000, "Description must be 1000 characters or fewer");
const website = z
  .string()
  .trim()
  .max(255, "Website must be 255 characters or fewer")
  .url("Enter a valid URL");
const contactEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Contact email must be 254 characters or fewer")
  .email("Enter a valid contact email");

/**
 * Optional form fields arrive as empty strings from an untouched input. An
 * empty string means "clear this field", so it is normalized to `null` rather
 * than being rejected as an invalid URL/email or silently ignored.
 */
const emptyToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable().optional());

export const createBusinessSchema = z.strictObject({
  name: businessName,
  description: emptyToNull(description),
  website: emptyToNull(website),
  contactEmail: emptyToNull(contactEmail),
});

export const updateBusinessSchema = z
  .strictObject({
    name: businessName.optional(),
    description: emptyToNull(description),
    website: emptyToNull(website),
    contactEmail: emptyToNull(contactEmail),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update",
  });

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParamSchema = z.object({ id: z.uuid("Invalid identifier") });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;
export type PaginationInput = z.infer<typeof paginationSchema>;

// ---------------------------------------------------------------------------
// Phase Two — wallets, invoices, public verification.
//
// Request schemas are `strictObject`, so an unknown key is a validation error
// exactly like Phase One. Response schemas describe the only fields the API
// will ever emit for these resources; the server mappers are typed against
// them, which makes an accidental PII leak a compile error.
// ---------------------------------------------------------------------------

/**
 * Shape check only. Checksum validity and normalization are enforced on the
 * server with viem `isAddress(..., { strict: true })` and `getAddress`,
 * because a regex cannot validate EIP-55.
 */
const evmAddress = z
  .string()
  .trim()
  .regex(/^0x[0-9a-fA-F]{40}$/, "Enter a valid EVM address");

export const createWalletChallengeSchema = z.strictObject({
  address: evmAddress,
  chainId: z.number().int().min(1).max(2_147_483_647),
});

export const verifyWalletChallengeSchema = z.strictObject({
  challengeId: z.uuid("Invalid challenge identifier"),
  // The SIWE message is echoed back so the server can re-verify every field.
  // Only its SHA-256 nonce digest is stored.
  message: z.string().min(1).max(2_000),
  signature: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]{128,130}$/, "Signature must be a hex-encoded secp256k1 signature"),
});

export const WALLET_STATUSES = ["ACTIVE", "REVOKED"] as const;
export type WalletStatus = (typeof WALLET_STATUSES)[number];

export const walletResponseSchema = z.object({
  id: z.string(),
  addressChecksum: z.string(),
  chainId: z.number().int(),
  status: z.enum(WALLET_STATUSES),
  verifiedAt: z.string(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const walletChallengeResponseSchema = z.object({
  challengeId: z.string(),
  message: z.string(),
  expiresAt: z.string(),
});

export const INVOICE_STATUSES = ["DRAFT", "PENDING", "PAID", "EXPIRED", "CANCELLED"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_EVENT_TYPES = [
  "CREATED",
  "ISSUED",
  "CANCELLED",
  "EXPIRED",
  "PAYMENT_SUBMITTED",
  "PAYMENT_CONFIRMED",
  "PAYMENT_REORG_REVIEW",
] as const;
export type InvoiceEventType = (typeof INVOICE_EVENT_TYPES)[number];

/**
 * Money is a positive base-10 integer string in the token's smallest unit.
 * Rejecting leading zeros, signs, decimals, exponents, and zero here means no
 * endpoint can receive a value that `Number()` might later mangle.
 */
const amountBaseUnits = z
  .string()
  .trim()
  .regex(
    /^[1-9][0-9]{0,77}$/,
    "Amount must be a positive integer string in base units (max 78 digits)",
  );

export const createInvoiceSchema = z.strictObject({
  merchantWalletId: z.uuid("Invalid wallet identifier"),
  description: z
    .string()
    .trim()
    .min(3, "Description must be at least 3 characters")
    .max(500, "Description must be 500 characters or fewer"),
  amountBaseUnits,
  customerName: emptyToNull(z.string().trim().max(120, "Customer name is too long")),
  customerEmail: emptyToNull(
    z.string().trim().toLowerCase().max(254).email("Enter a valid customer email"),
  ),
  // Omitted means "use the server default" (`INVOICE_DEFAULT_EXPIRY_DAYS`).
  // The schema cannot read server config, so the default is applied in the
  // service rather than duplicated here.
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export const invoiceListQuerySchema = z.object({
  ...paginationSchema.shape,
  status: z.enum(INVOICE_STATUSES).optional(),
});

export const invoiceResponseSchema = z.object({
  id: z.string(),
  publicId: z.string(),
  status: z.enum(INVOICE_STATUSES),
  description: z.string(),
  customerName: z.string().nullable(),
  customerEmail: z.string().nullable(),
  chainId: z.number().int(),
  tokenAddress: z.string().nullable(),
  tokenSymbol: z.string(),
  tokenDecimals: z.number().int(),
  amountBaseUnits: z.string(),
  contentHash: z.string(),
  hashVersion: z.number().int(),
  createdAt: z.string(),
  expiresAt: z.string(),
  txHash: z.string().nullable(),
  paidAt: z.string().nullable(),
  confirmations: z.number().int(),
  verificationUrl: z.string(),
});

/**
 * Public verification payload (design §4.3). Deliberately excludes customer
 * name/email, internal IDs, membership data, and the internal wallet ID.
 *
 * `recipientAddress` is the one wallet fact a payer needs to build the token
 * transfer. It is the address frozen on this invoice's original verified
 * wallet, returned in EIP-55 checksum form.
 */
export const publicInvoiceResponseSchema = z.object({
  publicId: z.string(),
  status: z.enum(INVOICE_STATUSES),
  amountBaseUnits: z.string(),
  tokenSymbol: z.string(),
  tokenDecimals: z.number().int(),
  chainId: z.number().int(),
  recipientAddress: evmAddress,
  contentHash: z.string(),
  issuer: z.object({ businessName: z.string() }),
  createdAt: z.string(),
  expiresAt: z.string(),
  paidAt: z.string().nullable(),
  txHash: z.string().nullable(),
});

export type CreateWalletChallengeInput = z.infer<typeof createWalletChallengeSchema>;
export type VerifyWalletChallengeInput = z.infer<typeof verifyWalletChallengeSchema>;
export type WalletResponse = z.infer<typeof walletResponseSchema>;
export type WalletChallengeResponse = z.infer<typeof walletChallengeResponseSchema>;
export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;
export type InvoiceResponse = z.infer<typeof invoiceResponseSchema>;
export type PublicInvoiceResponse = z.infer<typeof publicInvoiceResponseSchema>;

/** Phase Two route parameters. Named params, so `idParamSchema` does not fit. */
export const businessIdParamSchema = z.object({
  businessId: z.uuid("Invalid business identifier"),
});

export const walletIdParamSchema = z.object({
  businessId: z.uuid("Invalid business identifier"),
  walletId: z.uuid("Invalid wallet identifier"),
});

export const invoiceIdParamSchema = z.object({
  businessId: z.uuid("Invalid business identifier"),
  invoiceId: z.uuid("Invalid invoice identifier"),
});

/** Public identifiers are random base64url, never sequential or guessable. */
export const publicInvoiceParamSchema = z.object({
  publicId: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/, "Invalid invoice identifier"),
});

export const INVOICE_EVENT_ACTOR_TYPES = ["USER", "SYSTEM"] as const;
export type InvoiceEventActorType = (typeof INVOICE_EVENT_ACTOR_TYPES)[number];

export const invoiceEventResponseSchema = z.object({
  id: z.string(),
  type: z.enum(INVOICE_EVENT_TYPES),
  actorType: z.enum(INVOICE_EVENT_ACTOR_TYPES),
  actorUserId: z.string().nullable(),
  createdAt: z.string(),
});

// ---------------------------------------------------------------------------
// M6 — on-chain payment evidence and public network configuration.
// ---------------------------------------------------------------------------

export const CHAIN_TRANSACTION_STATES = ["SUBMITTED", "CONFIRMED", "FAILED", "REORGED"] as const;
export type ChainTransactionState = (typeof CHAIN_TRANSACTION_STATES)[number];

/**
 * A single observed ERC-20 `Transfer` log. `blockNumber` is a decimal string
 * because JSON has no bigint and block heights exceed 2^53 on some chains.
 */
export const chainTransactionResponseSchema = z.object({
  id: z.string(),
  chainId: z.number().int(),
  txHash: z.string(),
  logIndex: z.number().int(),
  fromAddress: z.string(),
  toAddress: z.string(),
  amountBaseUnits: z.string(),
  blockNumber: z.string(),
  confirmations: z.number().int(),
  state: z.enum(CHAIN_TRANSACTION_STATES),
  observedAt: z.string(),
  confirmedAt: z.string().nullable(),
});

export type ChainTransactionResponse = z.infer<typeof chainTransactionResponseSchema>;

/** Single-invoice response; the list shape omits the append-only trails. */
export const invoiceDetailResponseSchema = invoiceResponseSchema.extend({
  events: z.array(invoiceEventResponseSchema),
  transactions: z.array(chainTransactionResponseSchema),
});

export type InvoiceEventResponse = z.infer<typeof invoiceEventResponseSchema>;
export type InvoiceDetailResponse = z.infer<typeof invoiceDetailResponseSchema>;

/**
 * Public, non-secret network metadata used by the SPA to add/switch the QDay
 * chain and to render amounts. Served from server config so the network is
 * never hardcoded in the browser bundle.
 */
export const publicNetworkConfigSchema = z.object({
  chainId: z.number().int(),
  chainName: z.string(),
  rpcUrl: z.string(),
  explorerUrl: z.string(),
  tokenAddress: z.string().nullable(),
  tokenSymbol: z.string(),
  tokenDecimals: z.number().int(),
  confirmationsRequired: z.number().int(),
});

export type PublicNetworkConfig = z.infer<typeof publicNetworkConfigSchema>;

/** Optional business scope for the dashboard summary. */
export const dashboardQuerySchema = z.object({
  businessId: z.uuid("Invalid business identifier").optional(),
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
