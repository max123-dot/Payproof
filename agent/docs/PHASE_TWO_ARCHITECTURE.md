# PayProof Phase Two — Architecture Decision Record

**Status:** Proposed for review · **Phase:** 02 — Wallets, Invoices, Verification · **Baseline:** Phase One at `87ec0b5` · **Scope:** design only; this document changes no schema, migration, dependency, or runtime behaviour.

---

## 0. Summary and Open Decisions

Phase Two adds QDay Aevum wallet linking and invoice records on top of the Phase One foundation, without touching private keys or adding on-chain signing to the application. Wallet ownership is proven by a single-use SIWE challenge and stored as a normalized address tied to one business and one chain. Invoices are frozen at issuance, hashed with RFC 8785 plus SHA-256, and exposed through a minimal unauthenticated verification endpoint. Payment status changes only from on-chain evidence observed by a backend watcher, never from frontend input. The design reuses the existing tenant isolation, CSRF, rate-limit, and validation conventions unchanged.

### Open Decisions

| ID        | Question                                                  | Recommended default                                                                                                  | Owner |
| --------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----- |
| DECIDE-1  | Support EVM chains beyond QDay Aevum?                     | No. QDay Aevum testnet only; keep a server-side chain allow-list so another chain needs no schema change.            |       |
| DECIDE-2  | May one address be actively linked to several businesses? | No. One active link per `(chainId, addressLower)`; revoked links stay as history.                                    |       |
| DECIDE-3  | Challenge lifetime?                                       | 5 minutes.                                                                                                           |       |
| DECIDE-4  | Support ERC-1271 smart-contract wallets in the MVP?       | No. EOA only; reject contract wallets explicitly until ERC-1271 is added.                                            |       |
| DECIDE-5  | Roles allowed to link or revoke wallets?                  | `OWNER` and `ADMIN`; `MEMBER` read-only.                                                                             |       |
| DECIDE-6  | Roles allowed to create, issue, cancel invoices?          | `OWNER` and `ADMIN`; `MEMBER` read-only.                                                                             |       |
| DECIDE-7  | Store `paymentStatus` separately from invoice `status`?   | No. One lifecycle `status`; derive payment display from `status`, `txHash`, `paidAt`.                                |       |
| DECIDE-8  | Confirmations before `PAID`?                              | 12 on testnet, environment-configurable; production rule TBD.                                                        |       |
| DECIDE-9  | Watcher in-process or separate worker?                    | Separate worker; in-process is acceptable only for the first testnet demo.                                           |       |
| DECIDE-10 | Default invoice expiry?                                   | 30 days from issue, configurable per invoice.                                                                        |       |
| DECIDE-11 | Public verification rate limits?                          | 60/min per IP, 10/min per `publicId`; tune after observing traffic.                                                  |       |
| DECIDE-12 | May `MEMBER` create drafts?                               | No. Keep the MVP read-only; revisit if a drafting workflow is requested.                                             |       |
| DECIDE-13 | Multi-business UI in Phase Two?                           | Yes. Routes take `businessId`; the UI needs a selector instead of picking the earliest membership.                   |       |
| DECIDE-14 | How are token decimals obtained?                          | Read `decimals()` from the token contract at issuance, validate, snapshot on the invoice. tUSD8 = 6 (verified live). |       |
| DECIDE-15 | Same transaction hash for two invoices?                   | Reject the second with `409`; one chain transaction matches one invoice.                                             |       |
| DECIDE-16 | Chain reorganization?                                     | Require confirmations; if a reorg drops below threshold, flag for review and return to `PENDING`, never keep `PAID`. |       |
| DECIDE-17 | Invoice must reference an active verified wallet?         | Yes, an active wallet of the same business on the invoice chain.                                                     |       |
| DECIDE-18 | Store the payer address?                                  | Yes, from the verified `Transfer` → `from`; optional for legacy/self transfers and never proof by itself.            |       |

---

## 1. Existing Architecture (as found)

### 1.1 Paths inspected

Found: `implementation.md`; `docs/api-specification.md`; `docs/architecture.md`; `server/prisma/schema.prisma`; `server/src/app.ts`; `server/src/modules/auth/{auth.routes,auth.service}.ts`; `server/src/modules/businesses/{businesses.routes,businesses.service,businesses.authorization}.ts`; `server/src/modules/dashboard/{dashboard.routes,dashboard.service}.ts`; `server/src/middleware/{authenticate,csrf,error-handler,request-context,request-logger,validate}.ts`; `server/src/lib/{rate-limit,csrf,cookies,tokens,password,errors}.ts`; `server/src/config/env.ts`; `server/src/utils/mappers.ts`; `shared/src/{constants,schemas,types,index}.ts`; `client/src/App.tsx`; `client/src/lib/api.ts`; `client/src/features/businesses/`; `server/vitest.config.ts`; `server/tests/` (`auth`, `businesses`, `csrf`, `dashboard`, `health`, `password-reset`, `users` tests plus `global-setup.ts`, `helpers.ts`, `setup.ts`); client tests in `client/src/components/ui/Button.test.tsx`, `features/auth/LoginPage.test.tsx`, `features/dashboard/DashboardPage.test.tsx`, `lib/format.test.ts`, `routes/ProtectedRoute.test.tsx`; the four `package.json` files.

Not present: `server/src/modules/wallets/`, `server/src/modules/invoices/`, a public verification module or page, `contracts/`, and the packages `viem`, `siwe`, Playwright, Redis — all **NOT FOUND IN CODEBASE**.

### 1.2 Data model relevant to Phase Two

All from `server/prisma/schema.prisma`. `User` (UUID, unique `email`, `passwordHash`, `fullName`, `passwordChangedAt`, timestamps) owns many `Session`, `PasswordResetToken`, `BusinessMember`, `ActivityEvent`. `Session` stores unique `tokenHash`, `userId`, optional `ip`/`userAgent`, `createdAt`, `lastUsedAt`, `expiresAt`; cascade from `User`; indexes on `userId` and `expiresAt`. `PasswordResetToken` adds `usedAt?` and `(userId, expiresAt)`. `Business` has `name`, unique `slug`, optional `description`/`website`/`contactEmail`, `verificationStatus` (default `NOT_STARTED`), timestamps, and an index on `verificationStatus`. `BusinessMember` joins `userId` and `businessId` with `role` (default `MEMBER`), cascade on both sides, `@@unique([userId, businessId])`, indexes `(businessId, role)` and `(userId)`. `ActivityEvent` has `userId`, optional `businessId`, `type`, `summary`, `ip?`, `createdAt`, cascade from `User`, `SetNull` from `Business`, and indexes on both `createdAt` paths.

Enums: `Role` = `OWNER|ADMIN|MEMBER`; `VerificationStatus` = `NOT_STARTED|PENDING|VERIFIED|REJECTED|REQUIRES_REVIEW`; `ActivityType` (Phase One event list). No `Wallet`, `WalletChallenge`, `Invoice`, `InvoiceEvent`, or `ChainTransaction` model exists.

### 1.3 Auth, session, CSRF, rate limiting

- Opaque 32-byte session token, stored only as SHA-256 in `Session.tokenHash`, carried in the HttpOnly `pp_session` cookie (`middleware/authenticate.ts`, `lib/tokens.ts`, `lib/cookies.ts`).
- 7-day absolute expiry from `expiresAt` and 24-hour idle expiry from `lastUsedAt`, both enforced in `authenticate`; expired rows are deleted and `lastUsedAt` writes are throttled to once a minute.
- Rotation on login and password change; maximum 10 sessions per user; logout deletes the row and clears both cookies (`modules/auth/auth.service.ts`, `auth.routes.ts`).
- CSRF is signed double-submit: `GET /auth/csrf` returns `<nonce>.<HMAC-SHA256>` and sets the HttpOnly `pp_csrf` cookie; mutating requests must match `Origin`/`Referer` to `APP_ORIGIN` and send `X-CSRF-Token` equal to that cookie (`lib/csrf.ts`, `middleware/csrf.ts`). The client keeps the token in memory and retries once on `CSRF_INVALID` (`client/src/lib/api.ts`).
- Rate limiting is a bounded in-memory fixed-window map (`lib/rate-limit.ts`), per-IP and per-account on auth routes and global per-IP under `/api/v1`; health is exempt. It is single-process by design.
- Passwords use Argon2id (19 MiB, `t=2`, `p=1`); registration and reset responses are enumeration-safe.

### 1.4 Authorization

`requireBusinessMembership` re-reads the caller's membership for the `businessId` in the request and returns `404` for non-members; `requireBusinessRole` returns `403` (`modules/businesses/businesses.authorization.ts`). Editable roles come from `BUSINESS_EDIT_ROLES` (`OWNER`, `ADMIN`) in `shared/src/constants.ts`; `MEMBER` reads. Client-supplied roles are never trusted.

### 1.5 API and validation conventions

Base path `/api/v1`, routers mounted in `server/src/app.ts` with health before the rate limiter and CSRF middleware. Success envelope `{ "data": … }` or `{ "data": [ … ], "meta": { page, limit, total, totalPages } }`; error envelope `{ "error": { code, message, correlationId, details? } }`. Bodies are `z.strictObject` (unknown keys rejected), parsed by `validateRequest` into `req.validated`, never back into `req`; `params`, `query`, and `body` are validated separately with `idParamSchema` for UUIDs.

### 1.6 Frontend

Routes in `client/src/App.tsx`: public pages, then `/app` behind `ProtectedRoute` with `AppLayout`, then business, account, and security pages. No wallet, invoice, or verification route exists. TanStack Query handles data; `apiRequest` in `client/src/lib/api.ts` adds the CSRF header and retries once. The single-business assumption is explicit in `usePrimaryBusiness`, which calls `/businesses?page=1&limit=1` and returns `data[0]` (`client/src/features/businesses/queries.ts`); Phase Two must not build on it `[DECIDE-13]`.

### 1.7 Tests

Server: Vitest + Supertest against a real `payproof_test` database; `global-setup.ts` runs `prisma migrate deploy`, `fileParallelism: false` prevents truncation races, and `helpers.ts` supplies CSRF-aware agents, auth helpers, `resetDatabase`, and outbox readers. Client: Vitest + jsdom + React Testing Library with network mocked at the module boundary. Covered: health, auth/sessions, CSRF, tenant isolation, dashboard, password reset, users; client-side Button, formatting, LoginPage, ProtectedRoute, DashboardPage. Not covered: registration and business UI, wallets, invoices, verification, browser E2E.

### 1.8 Phase Two attachment points

| Piece               | Where it attaches                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Wallet API          | New `server/src/modules/wallets/{wallets.routes,wallets.service}.ts`, mounted in `server/src/app.ts`.                |
| Invoice API         | New `server/src/modules/invoices/{invoices.routes,invoices.service}.ts`, mounted there.                              |
| Public verification | New `server/src/modules/verification/{verification.routes,verification.service}.ts`.                                 |
| Payment watcher     | New `server/src/modules/payments/payments.watcher.ts`; no watcher exists today.                                      |
| Shared contracts    | `shared/src/{schemas,types,constants}.ts`.                                                                           |
| Database            | `server/prisma/schema.prisma` plus a committed migration under `server/prisma/migrations/`.                          |
| Dashboard           | `dashboard.service.ts` currently returns literal wallet and invoice counts of `0`.                                   |
| Limits              | `server/src/lib/rate-limit.ts`, `server/src/config/env.ts`, `agent/.env.example`.                                    |
| Frontend            | New `client/src/features/{wallets,invoices,verification}/` and route registration in `App.tsx`.                      |
| Tests               | New `server/tests/{wallets,invoices,payments,public-verification}.test.ts` and client tests beside the new features. |

---

## 2. Wallet Architecture

### 2.1 Model

A `Wallet` row records a proven control relationship, not a browser session: `id` UUID; `businessId` FK → `Business` (cascade); `addressLower` (uniqueness key); `addressChecksum` (EIP-55 display form); `chainId` integer; `verifiedAt`; `revokedAt?` (null = active); `createdByUserId` FK → `User` (`Restrict`); `createdAt`, `updatedAt`. Relations: `business`, `createdBy`, `walletChallenges`, `invoices`, `chainTransactions`. Display via viem `getAddress`; store the lowercase form separately for lookups. `viem` is a proposed dependency, **NOT FOUND IN CODEBASE**.

### 2.2 Supported networks

Primary network is the **QDay Aevum testnet, chain ID 44005**. No other chain is enabled by default `[DECIDE-1]`. Keep the allow-list in server config (e.g. `WALLET_ALLOWED_CHAIN_IDS=44005`), validate the chain ID inside the signed message, and reject anything else. The QDay RPC is `https://rpc-test.qday.info` and the explorer is `https://explorer-test.qday.info`.

### 2.3 Address normalization and uniqueness

Normalize every submitted address with `getAddress` (rejecting malformed checksums), derive `addressLower`, and return `addressChecksum`. Recommended default: one active link per `(chainId, addressLower)` globally rather than per business `[DECIDE-2]`, so a wallet cannot hold authority over two tenants at once; a revoked wallet may later link elsewhere with history preserved. Enforce with a partial unique index `UNIQUE (chainId, addressLower) WHERE revokedAt IS NULL`. Prisma cannot express partial indexes, so the migration must add raw SQL and a test must prove the second active link fails.

### 2.4 Ownership proof: SIWE (EIP-4361)

1. `POST …/wallets/challenges` takes the claimed address and chain ID.
2. The server normalizes it, checks the allow-list, generates a random nonce, stores only its hash, and returns `challengeId`, `expiresAt`, and the exact message to sign.
3. The message binds domain and URI to `APP_ORIGIN` plus nonce, chain ID, address, business ID (as a `Resources` URN), and expiry, so a signature for one tenant cannot be replayed against another.
4. The client signs with the wallet. Phase Two asks only for this SIWE signature — never a private key or seed phrase.
5. `POST …/wallets/verify` takes `challengeId`, `message`, `signature`; the server re-parses, checks domain, URI, nonce, chain, expiry, and business binding, then verifies with SIWE/viem `verifyMessage`.
6. The recovered signer must equal the address stored on the challenge, never an address supplied by the verify request.
7. The challenge is consumed atomically before the `Wallet` row is created.

### 2.5 Nonce rules

Expiry 5 minutes `[DECIDE-3]`. The nonce is at least 16 random bytes (base64url) and only its SHA-256 is stored. Consumption must be `UPDATE … SET usedAt = now() WHERE id = ? AND usedAt IS NULL AND expiresAt > now()` affecting exactly one row. Replay returns `409 WALLET_CHALLENGE_USED`; expiry returns `422 WALLET_CHALLENGE_EXPIRED`; a challenge from another user or business returns `404`. Retain rows 24 hours, then delete.

### 2.6 Smart-contract wallets

ERC-1271 is out of MVP scope `[DECIDE-4]`; Safe, Argent, and other contract wallets are rejected with an explicit message rather than a generic failure. Later support means calling `isValidSignature` and accepting that a contract wallet's ownership model differs from the EOA model.

### 2.7 Connection states

| State                | Meaning                            | Authorization effect                       |
| -------------------- | ---------------------------------- | ------------------------------------------ |
| `disconnected`       | No wallet in this browser.         | None.                                      |
| `connecting`         | Provider being contacted.          | None.                                      |
| `awaiting-signature` | Challenge issued.                  | None.                                      |
| `verifying`          | Signature submitted.               | None until the server confirms.            |
| `linked`             | An active `Wallet` row exists.     | Grants only what the member's role allows. |
| `wrong-network`      | Connected chain is not allowed.    | Invoice issuance blocked.                  |
| `rejected`           | User or server rejected the proof. | None.                                      |

Frontend state never authorizes anything; only the server row does.

### 2.8 Switching and disconnection

Account switch requires a new challenge; the old link is not revoked automatically and needs an explicit `OWNER`/`ADMIN` revoke. Network switch is checked server-side against the allow-list, and issuance stays blocked while the chain is unsupported. Browser disconnect proves nothing; revoking sets `revokedAt` server-side. `OWNER`/`ADMIN` link and revoke; `MEMBER` lists `[DECIDE-5]`.

---

## 3. Invoice Architecture

### 3.1 Proposed fields

`id` UUID; `publicId` unique, ≥128 bits of randomness (32 random bytes base64url, never sequential); `businessId`; `merchantWalletId` — an active verified wallet of the same business and chain `[DECIDE-17]`; `merchantAddressLower` — the wallet's lowercase address frozen at issue, used by the payable-key index and watcher matching; `createdByUserId`; `customerName?`; `customerEmail?`; `description`; `chainId`; `tokenAddress` (tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483`); `tokenSymbol`; `tokenDecimals` — snapshot read from the contract `[DECIDE-14]`, tUSD8 = 6; `amountBaseUnits` — positive integer string, never a float; `createdAt`; `expiresAt` — default 30 days `[DECIDE-10]`; `status`; `txHash?`; `paidAt?`; `payerAddress?` `[DECIDE-18]`; `confirmations`; `contentHash`; `hashVersion` (starts at `1`); `updatedAt`. No `paymentStatus` column exists in the MVP `[DECIDE-7]`; display states such as "submitted" derive from `ChainTransaction`.

### 3.2 Immutability

Once an invoice leaves `DRAFT`, these are frozen: `businessId`, `merchantWalletId`, customer fields, `description`, `chainId`, token fields, `amountBaseUnits`, `expiresAt` (except the system expiry transition), and `contentHash`. Corrections cancel and re-issue. The service layer must reject writes to frozen fields even if a future route exposes an update, and a test must prove it.

### 3.3 Audit trail

`InvoiceEvent` is append-only: `invoiceId`, `type` (`CREATED`, `ISSUED`, `CANCELLED`, `EXPIRED`, `PAYMENT_SUBMITTED`, `PAYMENT_CONFIRMED`, `PAYMENT_REORG_REVIEW`), `actorType` (`USER`/`SYSTEM`), `actorUserId?`, small non-PII `metadata` JSON, `createdAt`, indexed on `(invoiceId, createdAt)`. Application code never updates or deletes these rows.

### 3.4 Lifecycle

| From      | To          | Actor           | Rule                                                               |
| --------- | ----------- | --------------- | ------------------------------------------------------------------ |
| —         | `DRAFT`     | `OWNER`/`ADMIN` | Created, not issued. Optional in the MVP.                          |
| `DRAFT`   | `PENDING`   | `OWNER`/`ADMIN` | Issue; content freezes.                                            |
| `PENDING` | `PAID`      | Watcher only    | Verified chain evidence plus confirmations `[DECIDE-8]`.           |
| `PENDING` | `EXPIRED`   | System job      | `expiresAt` passed with no confirmed payment.                      |
| `DRAFT`   | `CANCELLED` | `OWNER`/`ADMIN` | No payment can exist.                                              |
| `PENDING` | `CANCELLED` | `OWNER`/`ADMIN` | Only with no confirmed payment; a submitted hash is a review case. |
| terminal  | —           | —               | `PAID`, `EXPIRED`, `CANCELLED` never transition.                   |

`MEMBER` may list and read but not create, issue, or cancel `[DECIDE-6]`, and may not create drafts `[DECIDE-12]`.

### 3.5 Payment rule

Only chain evidence moves an invoice to `PAID`. A frontend report, a user-entered hash, or a `SUBMITTED` `ChainTransaction` never changes `status`. The watcher verifies chain ID, token contract, `Transfer` recipient, exact amount, transaction success, and confirmation count; any failure keeps the invoice `PENDING` and records an event. One transaction matches one invoice `[DECIDE-15]`.

Because an ERC-20 `Transfer` carries no invoice reference, matching must be unique. The watcher
never chooses the oldest candidate: zero matches or multiple matches are stored in
`UnmatchedTransfer` (`NO_MATCH` / `AMBIGUOUS`, unique on `(chainId, txHash, logIndex)`) and are
never auto-assigned. A log recorded as ambiguous stays fail-closed even if only one candidate
later remains. Invoice creation therefore rejects a second simultaneously payable invoice with
the same recipient, chain, token contract, and exact base-unit amount
(`409 INVOICE_DUPLICATE_PAYMENT`), backed by a PostgreSQL partial unique index rather than an
application-only check.

### 3.6 Amount validation

`amountBaseUnits` must be a base-10 integer string: no sign, decimal point, exponent, or leading `+`; greater than zero; capped in length (e.g. 78 digits); parsed with bigint/decimal-safe arithmetic, never `Number()` or `parseFloat()`; rejected rather than rounded when it cannot be represented at the token's decimals.

### 3.7 Integrity hash

Serialize the immutable fields in fixed order with RFC 8785 JSON Canonicalization and hash the UTF-8 bytes with SHA-256, storing `contentHash` and `hashVersion`. This proves a displayed record matches the stored value; it does **not** prove issuer identity. Issuer signatures are future work requiring a key-custody review, and Phase Two designs or stores no signing keys.

---

## 4. Authorization and Security

### 4.1 Endpoint security table

| Endpoint                                                  | Auth    | Role                         | Tenant rule                                        | CSRF | Limit                             |
| --------------------------------------------------------- | ------- | ---------------------------- | -------------------------------------------------- | ---- | --------------------------------- |
| `POST /businesses/:businessId/wallets/challenges`         | Session | `OWNER`/`ADMIN` `[DECIDE-5]` | Member of `:businessId`, else `404`                | Yes  | wallet-challenge                  |
| `POST /businesses/:businessId/wallets/verify`             | Session | `OWNER`/`ADMIN`              | Challenge owned by caller and business, else `404` | Yes  | wallet-verify                     |
| `GET /businesses/:businessId/wallets`                     | Session | any member                   | Member, else `404`                                 | No   | api                               |
| `DELETE /businesses/:businessId/wallets/:walletId`        | Session | `OWNER`/`ADMIN`              | Wallet in `:businessId`, else `404`                | Yes  | api                               |
| `POST /businesses/:businessId/invoices`                   | Session | `OWNER`/`ADMIN` `[DECIDE-6]` | Member; wallet in same business                    | Yes  | invoice-create                    |
| `GET /businesses/:businessId/invoices`                    | Session | any member                   | Member; that business only                         | No   | api                               |
| `GET /businesses/:businessId/invoices/:invoiceId`         | Session | any member                   | Invoice in `:businessId`, else `404`               | No   | api                               |
| `POST /businesses/:businessId/invoices/:invoiceId/cancel` | Session | `OWNER`/`ADMIN`              | Same business; bad state `409`                     | Yes  | api                               |
| `GET /public/invoices/:publicId`                          | None    | —                            | Public ID only                                     | No   | public-verification `[DECIDE-11]` |

Wallet and invoice buckets join the existing in-memory limiter, which remains valid only while the API is one process.

### 4.2 Tenant isolation

Every authenticated wallet and invoice route calls the existing `requireBusinessMembership` helper or an equivalent with identical semantics. Cross-business access returns `404`, not `403`. Rows looked up by their own ID are additionally constrained by `businessId` in the query itself; fetching by ID and checking ownership in JavaScript is not sufficient.

### 4.3 Public verification payload

The unauthenticated endpoint returns only `publicId`, `status`, `amountBaseUnits`, `tokenSymbol`, `tokenDecimals`, `chainId`, `contentHash`, `issuer.businessName`, `createdAt`, `expiresAt`, `paidAt?`, `txHash?`. It never returns `customerName`, `customerEmail`, internal IDs, member data, wallet ownership, or session data, nor `contactEmail` or `website`.

### 4.4 Replay and tampering

Challenges are single-use and expire in 5 minutes `[DECIDE-3]`. `ChainTransaction` is unique on `(chainId, txHash, logIndex)` and maps to one invoice `[DECIDE-15]`. Invoice content is frozen and enforced read-only, with a test attempting modification and expecting `409`/`422`. `publicId` is random, so enumeration reveals no volume. A single block observation is never final; reorgs force review `[DECIDE-16]`.

---

## 5. QDay Integration Preparation

### 5.1 Network and contracts

Primary network: **QDay Aevum testnet, chain ID 44005**. Settlement token: **tUSD8 ERC-20** at `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals), RPC `https://rpc-test.qday.info`, explorer `https://explorer-test.qday.info`. Any smart contracts belong in a separate `contracts/` directory using Solidity and Foundry; that directory is **NOT FOUND IN CODEBASE** and is design-only. Phase Two deploys nothing and moves no funds. No private key, seed phrase, or signing key is stored, requested, or handled; the only signature requested is SIWE, and transfers are initiated by the payer.

### 5.2 Off-chain record versus on-chain evidence

| Item               | Off-chain                            | On-chain                   | Trust rule                                                    |
| ------------------ | ------------------------------------ | -------------------------- | ------------------------------------------------------------- |
| Invoice content    | Row + `contentHash`                  | None                       | Issuer's record; hash proves integrity, not identity.         |
| Merchant authority | `Wallet` with `verifiedAt`           | One SIWE verification      | Trusted after server verification, not re-proven per invoice. |
| Payment            | `ChainTransaction`, events, `txHash` | `Transfer` log + receipt   | `PAID` only after verification and confirmations.             |
| Amount/token       | Snapshot                             | Event `value` and contract | Must match exactly; mismatch fails.                           |
| Finality           | `confirmations`                      | Block depth                | Threshold required `[DECIDE-8]`; reorg review `[DECIDE-16]`.  |

### 5.3 Payment confirmation flow

The payer transfers in their own wallet. The public invoice page reads the invoice's frozen
`recipientAddress`, token contract, chain, and exact base-unit amount from the allow-listed
payload, connects an injected EIP-1193 wallet, switches/adds QDay, and encodes
`transfer(address,uint256)` locally with BigInt arithmetic. The wallet signs and submits; the
page shows the hash but never marks the invoice paid. The watcher fetches the receipt through
viem and checks chain 44005, the tUSD8 contract, a `Transfer` to the invoice's original
recipient, the exact amount, success, and confirmations; only then does it set `PAID` with
`txHash`, `paidAt`, `payerAddress`, `confirmations`, and an appended event. The page polls the
public endpoint until the backend reports a terminal status.

### 5.4 Watcher deployment and reorgs

Default to a separate worker `[DECIDE-9]` with a bounded poll interval and idempotent processing keyed by `(chainId, txHash, logIndex)`; an in-process job is acceptable for the first demo but must not block requests. Require 12 confirmations by default `[DECIDE-8]`. If a reorg drops below the threshold, return the invoice to `PENDING`, append a review event, and alert an operator rather than leaving `PAID` `[DECIDE-16]`.

---

## 6. Proposed Data Model

Design only; `schema.prisma` holds six models today.

**`Wallet`** — fields in §2.1. Indexes `(businessId, revokedAt)` and `(createdByUserId)`, plus the raw-SQL partial unique index from §2.3.

**`WalletChallenge`** — `id`; `businessId` (cascade); `userId` (cascade, binds the challenge to one caller); `walletId?` set on success; `addressLower` (the recovered signer must equal it); `chainId`; `nonceHash` unique; `issuedAt`; `expiresAt`; `usedAt?`. Index `(businessId, userId, expiresAt)`; rows purged after 24 hours.

**`Invoice`** — fields in §3.1. Constraints: `@@unique([publicId])`, indexes `(businessId, status, createdAt)`, `(businessId, expiresAt)`, `(merchantWalletId)`, `(merchantAddressLower)`, `(createdByUserId)`; partial unique index `(chainId, merchantAddressLower, lower(tokenAddress), amountBaseUnits) WHERE status = 'PENDING'`; `businessId` cascades, `merchantWalletId` and `createdByUserId` restrict.

**`InvoiceEvent`** — fields in §3.3, index `(invoiceId, createdAt)`, no update or delete path in the service layer.

**`ChainTransaction`** — `id`; `invoiceId` (cascade); `chainId`; `txHash`; `logIndex`; `fromAddress`; `toAddress`; `amountBaseUnits`; `blockNumber` (bigint); `confirmations`; `state` (`SUBMITTED|CONFIRMED|FAILED|REORGED`); `observedAt`; `confirmedAt?`. Constraint `@@unique([chainId, txHash, logIndex])`, index `(invoiceId, state)`, and only `state = CONFIRMED` may drive `PAID` `[DECIDE-15]`.

**`UnmatchedTransfer`** — durable evidence for a transfer that matched zero or multiple open invoices: `id`; `chainId`; `tokenAddress`; `txHash`; `logIndex`; `fromAddress`; `toAddress`; `amountBaseUnits`; `blockNumber`; `blockHash`; `reason` (`NO_MATCH|AMBIGUOUS`); `candidateInvoiceIds[]`; `observedAt`; `lastObservedAt`; `resolvedAt?`; `resolutionNote?`. Constraint `@@unique([chainId, txHash, logIndex])` makes rescans idempotent. No automatic process may resolve one of these into a payment.

**Multi-business.** Every new table carries `businessId`, directly or through `invoiceId`, and every query filters on it. `usePrimaryBusiness` must be replaced by an explicit selector `[DECIDE-13]`, and the server must never gain a "primary" business concept. **Migrations are future work:** a committed SQL file under `server/prisma/migrations/`, the partial index by hand, and a documented rollback. Because Prisma cannot express partial or expression indexes, `Invoice_pending_payment_key` is invisible to `schema.prisma`; a future `migrate dev` diff that proposes dropping it must be corrected by hand.

---

## 7. API Surface

All routes live under `/api/v1` and use the Phase One envelope. New codes: `WALLET_CHALLENGE_USED`, `WALLET_CHALLENGE_EXPIRED`, `WALLET_ALREADY_LINKED`, `INVOICE_IMMUTABLE`, `INVOICE_INVALID_STATE`, `INVOICE_DUPLICATE_PAYMENT`, `INVOICE_RECIPIENT_UNAVAILABLE`, `PAYMENT_ALREADY_RECORDED`.

| Method   | Path                                                 | Auth    | Role            | Limit               |
| -------- | ---------------------------------------------------- | ------- | --------------- | ------------------- |
| `POST`   | `/businesses/:businessId/wallets/challenges`         | Session | `OWNER`/`ADMIN` | wallet-challenge    |
| `POST`   | `/businesses/:businessId/wallets/verify`             | Session | `OWNER`/`ADMIN` | wallet-verify       |
| `GET`    | `/businesses/:businessId/wallets`                    | Session | any member      | api                 |
| `DELETE` | `/businesses/:businessId/wallets/:walletId`          | Session | `OWNER`/`ADMIN` | api                 |
| `POST`   | `/businesses/:businessId/invoices`                   | Session | `OWNER`/`ADMIN` | invoice-create      |
| `GET`    | `/businesses/:businessId/invoices`                   | Session | any member      | api                 |
| `GET`    | `/businesses/:businessId/invoices/:invoiceId`        | Session | any member      | api                 |
| `POST`   | `/businesses/:businessId/invoices/:invoiceId/cancel` | Session | `OWNER`/`ADMIN` | api                 |
| `GET`    | `/public/invoices/:publicId`                         | None    | —               | public-verification |

**Wallet challenge.** Request `{ "address": "0xAbC…123", "chainId": 44005 }`; `201` returns `{ challengeId, message, expiresAt }`, where `message` is the full SIWE string (domain, URI, address, business binding, `Chain ID: 44005`, nonce, issued-at, 5-minute expiry, `Resources: urn:payproof:business:<id>`). `400` for a bad address or unsupported chain; `409 WALLET_ALREADY_LINKED` if active elsewhere `[DECIDE-2]`.

**Wallet verify.** Request `{ challengeId, message, signature }`; `201` returns `{ id, addressChecksum, chainId, status: "ACTIVE", verifiedAt }`. `404` for another user's or business's challenge; `409 WALLET_CHALLENGE_USED`; `422 WALLET_CHALLENGE_EXPIRED` `[DECIDE-3]`; `422` for domain, URI, nonce, chain, or signer mismatch; `422` for a contract wallet `[DECIDE-4]`.

**List and revoke.** `GET` returns the wallet array plus `meta`. `DELETE` returns `{ id, revokedAt }` and is idempotent — revoking twice returns the existing timestamp; a wallet from another business is `404`.

**Create invoice.** Request `{ merchantWalletId, description, amountBaseUnits: "125000000", customerName?, customerEmail?, expiresInDays: 30, issue: true }`; `201` returns `{ id, publicId, status: "PENDING", chainId, tokenSymbol, tokenDecimals, amountBaseUnits, contentHash: "sha256:…", hashVersion: 1, createdAt, expiresAt, verificationUrl }`. Token fields come from server configuration, never the request `[DECIDE-14]`; the wallet must be active in `:businessId` on that chain `[DECIDE-17]`; `issue: false` yields `DRAFT`.

**Read, list, cancel.** Listing supports `status`, `page`, `limit` with standard `meta`; a single read includes its `events`. Cancel returns `409 INVOICE_INVALID_STATE` for terminal invoices and for `PENDING` invoices with a `SUBMITTED` transaction.

**Public verification.** `200` returns `{ publicId, status, chainId, tokenSymbol, tokenDecimals, amountBaseUnits, issuer: { businessName }, contentHash, hashVersion, createdAt, expiresAt, paidAt, txHash }`. Unknown IDs are `404`. No customer fields, membership, or wallet data (§4.3). Limits 60/min per IP and 10/min per `publicId` `[DECIDE-11]`.

---

## 8. Test Matrix

Conventions follow `server/tests/helpers.ts` (real PostgreSQL, CSRF-aware agents). Signatures use **ephemeral keys generated per test run** (viem `generatePrivateKey`); nothing is committed, logged, or reused. Playwright is **NOT FOUND IN CODEBASE**; browser coverage is proposed only.

| #   | Case                                                  | Expected                         | File                          |
| --- | ----------------------------------------------------- | -------------------------------- | ----------------------------- |
| 1   | Valid SIWE signature                                  | `201`, one active row            | `wallets.test.ts`             |
| 2   | Signature from another key                            | `422`, no row                    | `wallets.test.ts`             |
| 3   | Message tampered after signing                        | `422`                            | `wallets.test.ts`             |
| 4   | Replayed nonce                                        | `409`, still one row             | `wallets.test.ts`             |
| 5   | Challenge expired by 1 s                              | `422 EXPIRED`                    | `wallets.test.ts`             |
| 6   | Challenge of another user/business                    | `404`                            | `wallets.test.ts`             |
| 7   | `MEMBER` links or revokes                             | `403`                            | `wallets.test.ts`             |
| 8   | Unauthenticated wallet route                          | `401`                            | `wallets.test.ts`             |
| 9   | Address active in another business                    | `409`                            | `wallets.test.ts`             |
| 10  | Relink after revoke                                   | `201`, history kept              | `wallets.test.ts`             |
| 11  | Unsupported chain                                     | `400`                            | `wallets.test.ts`             |
| 12  | Contract-wallet signature                             | `422`                            | `wallets.test.ts`             |
| 13  | `"1.5"`, `"-1"`, `"1e8"`, `"0"`, 79 digits            | `400`/`422`, no row              | `invoices.test.ts`            |
| 14  | Wallet of another business                            | `404`                            | `invoices.test.ts`            |
| 15  | Revoked wallet at issuance                            | `422`                            | `invoices.test.ts`            |
| 16  | `MEMBER` creates/issues/cancels                       | `403`                            | `invoices.test.ts`            |
| 17  | Cross-tenant read or cancel                           | `404`                            | `invoices.test.ts`            |
| 18  | Frozen field modified post-issue                      | `409`                            | `invoices.test.ts`            |
| 19  | Duplicate `publicId` generation                       | retried, unique holds            | `invoices.test.ts`            |
| 20  | Expiry job on overdue invoice                         | `EXPIRED` + event                | `invoices.test.ts`            |
| 21  | Cancel terminal invoice                               | `409`                            | `invoices.test.ts`            |
| 22  | Frontend-submitted hash only                          | `SUBMITTED`, not `PAID`          | `invoices.test.ts`            |
| 23  | Watcher: correct token, amount, recipient, depth      | `PAID` + event                   | `payments.test.ts`            |
| 24  | Watcher: wrong amount, token, recipient, or failed tx | stays `PENDING`                  | `payments.test.ts`            |
| 25  | Same hash on two invoices                             | `409` `[DECIDE-15]`              | `payments.test.ts`            |
| 26  | Reorg below threshold                                 | back to `PENDING` + review event | `payments.test.ts`            |
| 27  | Public payload allow-list                             | no PII or internal IDs           | `public-verification.test.ts` |
| 28  | Public rate limits                                    | `429` + `Retry-After`            | `public-verification.test.ts` |
| 29  | Job run twice                                         | no duplicate events              | `payments.test.ts`            |

Client tests: `wrong-network` blocks issuance and a rejected signature sends no request; the invoice form rejects zero and non-integer amounts via the shared schema; the business selector drives `businessId` `[DECIDE-13]`; the verification page renders only allowed fields. A proposed Playwright flow (link → create → verify) is not part of Phase Two delivery.

---

## 9. Implementation Milestones

| #                                   | Deliverable                       | Files                                                                     | DB / API / UI                                     | Done when                                                                                  |
| ----------------------------------- | --------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **M1** Design and shared contracts  | Frozen vocabulary and wire shapes | `shared/src/{constants,schemas,types}.ts`                                 | Zod schemas and enums only                        | Client and server compile against one set of schemas; `strictObject` rejects unknown keys. |
| **M2** Wallet challenge/verify      | SIWE proof, headless              | `server/src/modules/wallets/*`, `server/src/lib/siwe.ts`, `app.ts`        | `Wallet`, `WalletChallenge`; two routes           | Cases 1-12 pass; single-use nonce proven under concurrency.                                |
| **M3** Link, revoke, UI             | Connect and manage wallets        | `client/src/features/wallets/*`, `App.tsx`, `api.ts`                      | List/revoke routes; `/app/wallets`                | Owner links and revokes; `MEMBER` read-only; wrong-network visible.                        |
| **M4** Invoices without chain       | Issue and manage                  | `server/src/modules/invoices/*`, shared schemas                           | `Invoice`, `InvoiceEvent`; create/list/get/cancel | Cases 13-21 pass; immutability enforced; expiry job works; dashboard counts become real.   |
| **M5** Public verification and hash | Verifiable record                 | `server/src/modules/verification/*`, `client/src/features/verification/*` | Public route; RFC 8785 + SHA-256                  | Payload allow-list passes; hash reproducible; no PII.                                      |
| **M6** Read-only testnet watcher    | Chain evidence only               | `server/src/modules/payments/*`, env config                               | `ChainTransaction`; worker entry                  | Cases 22-26, 29 pass; `PAID` reachable only via verified receipt.                          |
| **M7** Hardening                    | Operational readiness             | `SECURITY.md`, `docs/api-specification.md`, env docs                      | Limiter tuning, alerts                            | Full suite, lint, format, typecheck clean; residual risks documented.                      |

Each milestone ships its own migration and leaves the branch green.

---

## 10. Recommendation

**Safest architecture.** Keep every trust decision server-side: SIWE for wallets, immutable hashed invoices, chain evidence alone for payment. Store no keys, accept no client-asserted payment state, resolve tenants from `businessId` with `404` for non-members, and keep the watcher off the request path `[DECIDE-9]`. Contracts, issuer signatures, and settlement wait for a key-custody review.

**Simplest MVP.** M2-M3 plus M4 already deliver the core promise: prove wallet ownership and issue a tamper-evident invoice. Add M5, then the read-only watcher in M6, and postpone the rest.

**Risks.** QDay specifics were verified live against the testnet RPC (chain 44005, tUSD8 at `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals); the watcher still refuses to run if any of these drift. The limiter is single-process and needs a shared store before scaling. EOA-only verification excludes contract wallets `[DECIDE-4]`. A hash proves integrity, not issuer identity, and users may over-trust it. Reorg handling is the most defect-prone area `[DECIDE-16]`, and the multi-business selector `[DECIDE-13]` disrupts an assumption baked into the client.

**Postponed.** ERC-1271, multi-chain, issuer signing keys, on-chain anchoring, payment initiation by PayProof, refunds and partial payments, consumer webhooks, Redis-backed limiting, and Playwright E2E.

**Order.** M1 → M2 → M3 → M4 → M5, a checkpoint to resolve QDay unknowns, then M6 → M7. Settle `DECIDE-1`–`DECIDE-5` before M2; `DECIDE-6`, `DECIDE-10`, `DECIDE-12`, `DECIDE-13` before M4; `DECIDE-7`, `DECIDE-11`, `DECIDE-14`, `DECIDE-15`, `DECIDE-17`, `DECIDE-18` before M5-M6; and `DECIDE-8`, `DECIDE-9`, `DECIDE-16` before M6.
