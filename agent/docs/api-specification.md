# API specification — PayProof Phase One & Two

Base path **`/api/v1`**. JSON in/out. UTF-8. Dates ISO-8601 UTC. UUID identifiers.

---

## Envelope

```jsonc
// success
{ "data": { /* … */ } }
{ "data": [ /* … */ ], "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }

// error
{ "error": { "code": "VALIDATION_ERROR", "message": "Some fields need attention.",
             "correlationId": "…", "details": [ { "field": "email", "message": "…" } ] } }
```

**Consistent error codes:** `VALIDATION_ERROR` 422 · `INVALID_JSON` 400 ·
`PAYLOAD_TOO_LARGE` 413 · `UNSUPPORTED_MEDIA_TYPE` 415 · `UNAUTHENTICATED` 401 ·
`INVALID_CREDENTIALS` 401 · `INVALID_PASSWORD` 400 · `INVALID_RESET_TOKEN` 400 ·
`FORBIDDEN` 403 · `NOT_FOUND` 404 · `CONFLICT` 409 · `RATE_LIMITED` 429 (`Retry-After`) ·
`WALLET_CHALLENGE_USED` 409 · `WALLET_CHALLENGE_EXPIRED` 422 · `WALLET_ALREADY_LINKED` 409 ·
`INVOICE_IMMUTABLE` 409 · `INVOICE_INVALID_STATE` 409 · `INVOICE_DUPLICATE_PAYMENT` 409 ·
`INVOICE_RECIPIENT_UNAVAILABLE` 409 · `PAYMENT_ALREADY_RECORDED` 409 ·
`CSRF_INVALID` 403 · `ORIGIN_NOT_ALLOWED` 403 · `SERVICE_UNAVAILABLE` 503 ·
`INTERNAL_ERROR` 500. Internal messages are never returned. `correlationId` also returns as
`x-request-id`. No stack traces.

**Unknown fields are rejected.** All bodies are `z.strictObject`. Bodies ≤ 100 kB.

## Auth model

Opaque session cookie `pp_session` (HttpOnly, SameSite=Lax, Secure in prod, `Path=/`),
server-side record keyed by SHA-256 of the token, 7-day absolute + 24-hour idle, rotated on
login and password change, max 10/user.

**CSRF on every non-GET `/api/v1` request:**

1. `Origin` (or `Referer`) must equal `APP_ORIGIN`.
2. `X-CSRF-Token` must equal the `pp_csrf` cookie, which must be a server-signed token from
   `GET /auth/csrf`. Both cookies are HttpOnly.

**Rate limiting** per IP and per account on auth endpoints; global per IP on `/api/v1`;
`GET /api/v1/health` exempt. `429` + `Retry-After`.

**401 vs 403 vs 404:** no session → `401`. Authenticated but insufficient role on an object
you _can_ see → `403`. Non-member / unknown object → **`404`** (no existence leak).

---

## Health

| Method | Path             | Auth | Notes                                                                                                        |
| ------ | ---------------- | ---- | ------------------------------------------------------------------------------------------------------------ |
| GET    | `/api/v1/health` | none | `{status, timestamp, uptimeSeconds, database}`; `503` when DB down; `Cache-Control` not forced here; no CSRF |

---

## Auth endpoints

### `GET /auth/csrf`

→ `200 { data: { csrfToken } }`. Sets `pp_csrf`. `Cache-Control: no-store`. Refreshable.

### `POST /auth/register` _(CSRF)_

Body `{ email, password, fullName }` — email trimmed+lowercased (≤254), password **12–128**
chars, name 2–120. Unknown keys rejected.
→ `201 { data: { message } }`. **Identical** response for new and already-registered email; no
auto-login; existing account receives a notice email instead. Registration is rate-limited per IP.
→ `422` `VALIDATION_ERROR` with `details[]`.

### `POST /auth/login` _(CSRF)_

Body `{ email, password }`.
→ `200 { data: { user } }`. Rotates session. **Identical 401 `INVALID_CREDENTIALS`** for
unknown email and wrong password; dummy Argon2 work on unknown email. Per-IP + per-account
limit → `429`. Opportunistic rehash. `user = { id, email, fullName, createdAt, updatedAt }`.

### `POST /auth/logout` _(CSRF)_

→ `200`. Deletes server-side session; clears `pp_session` + `pp_csrf`. Works without an active
session. Logout is not enumeration-sensitive.

### `GET /auth/me`

→ `200 { data: { user } }`. `401` otherwise. `Cache-Control: no-store`.

### `GET /users/me`

→ `200 { data: { user } }`. `401` otherwise. `Cache-Control: no-store`.

### `PATCH /users/me` _(CSRF)_

Body `{ fullName }` (2–120, trimmed, unknown keys rejected).
→ `200 { data: { user } }`. `422`.

### `POST /auth/change-password` _(CSRF, auth)_

Body `{ currentPassword, newPassword }` (new 12–128, must differ from current).
→ `200`. Requires current password. **Revokes every session**, issues a fresh session cookie
for the caller. Wrong current password → `400 INVALID_PASSWORD`. `422` on reuse/weakness.
Activity `PASSWORD_CHANGED`.

### `GET /auth/sessions` _(auth)_

Query `page`, `limit` (1–100, default 20/…). → `200 { data: SessionDto[], meta }`.
`SessionDto { id, createdAt, lastUsedAt, expiresAt, ip, userAgent, current }`. **No token
material.** `Cache-Control: no-store`.

### `DELETE /auth/sessions/:id` _(CSRF, auth)_

→ `200 { data: { message, currentRevoked } }`. Only your own sessions; `404` otherwise.
`currentRevoked` clears the session cookie. `id` must be a UUID.

### `POST /auth/forgot-password` _(CSRF)_

Body `{ email }`.
→ `200 { data: { message } }`. **Identical** message for known/unknown email. Sends a
single-use, 60-minute link (`APP_ORIGIN/reset-password?token=…`); opaque token; only hash
stored; previous unused tokens invalidated; **token never logged**; dev mailer writes
`.local/mail-outbox/*.eml`. Per-IP + per-account limit. Activity `PASSWORD_RESET_REQUESTED`.

### `POST /auth/reset-password` _(CSRF)_

Body `{ token, password }` (token 32–256, password 12–128).
→ `200 { data: { message } }`. Invalid/expired/already-used token → `400 INVALID_RESET_TOKEN`.
Atomic single-use; **revokes all sessions**. Activity `PASSWORD_RESET_COMPLETED`.

---

## Business endpoints _(all require auth; CSRF on mutations; `Cache-Control: no-store`)_

`BusinessDto { id, name, slug, description, website, contactEmail, verificationStatus, createdAt, updatedAt, role }`
`verificationStatus ∈ NOT_STARTED | PENDING | VERIFIED | REJECTED | REQUIRES_REVIEW`
`role ∈ OWNER | ADMIN | MEMBER` — caller's membership. `slug` immutable.

| Method | Path                      | Notes                                                                                                                                                                                                                                       |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/businesses`             | `{ name(2–120), description?, website?, contactEmail? }` (optionals `""`/`null`→`null`, unknown keys rejected) → `201`. Creates **OWNER** membership in the same transaction. Slug derived + uniqueness retry. Activity `BUSINESS_CREATED`. |
| GET    | `/businesses`             | `page`,`limit` → `200` + meta. **Only memberships.**                                                                                                                                                                                        |
| GET    | `/businesses/:id`         | member → `200`; else `404`.                                                                                                                                                                                                                 |
| PATCH  | `/businesses/:id`         | `OWNER`/`ADMIN`. `{ name?, description?, website?, contactEmail? }`; empty string/`null` clears. `verificationStatus` **not writable**. `422` on empty body. `403` for `MEMBER`. `404` for non-member. Activity `BUSINESS_UPDATED`.         |
| GET    | `/businesses/:id/members` | any member. `page`,`limit`. `BusinessMemberDto { id, role, createdAt, user: { id, fullName, email } }`. No password data. `404` non-member.                                                                                                 |

`:id` must be a UUID → `422`.

**Not implemented in Phase One** (Phase Two): `DELETE /businesses/:id`, member invitation,
role change, member removal, verification workflow, wallet/invoice endpoints, public
verification API.

---

## Dashboard

### `GET /dashboard` _(auth; `Cache-Control: no-store`)_

Everything is read from PostgreSQL. `wallets` counts active (non-revoked) wallet links and
`invoices` counts invoices for the scoped business; nothing is fabricated.

Optional query `businessId` scopes the response to one membership. A business the caller does
not belong to returns `404 NOT_FOUND`, never `403`, so existence is not disclosed.

```jsonc
{
  "data": {
    "user": { "id": "…", "email": "…", "fullName": "…", "createdAt": "…", "updatedAt": "…" },
    "business": { /* BusinessDto */ } | null,
    "stats": { "wallets": 1, "invoices": 3, "members": 1 },
    "profileCompletion": { "completed": 2, "total": 4, "percent": 50, "missing": ["website", "contactEmail"] },
    "recentActivity": [ { "id": "…", "type": "USER_LOGGED_IN", "summary": "Signed in",
                          "businessId": null, "createdAt": "…" } ],   // ≤ 8, user-scoped
    "securityNotices": [ { "id": "…", "severity": "info|warning", "message": "…" } ]
  }
}
```

---

## Phase Two — wallets _(auth; CSRF on mutations; membership-first)_

Every path carries `:businessId`; a non-member always receives `404 NOT_FOUND`. Addresses are
normalized with EIP-55; the server stores the lowercase form for lookups. No private key,
seed phrase, or signing key is ever requested, stored, or logged.

`WalletDto { id, addressChecksum, chainId, status, verifiedAt, revokedAt, createdAt }`
`status ∈ ACTIVE | REVOKED`

| Method | Path                                         | Notes                                                                                                                                                                                                                                                                                          |
| ------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/businesses/:businessId/wallets/challenges` | `{ address, chainId }`. `chainId` must be in `WALLET_ALLOWED_CHAIN_IDS` → `201 { challengeId, message, expiresAt }`. Stores only a SHA-256 nonce digest; TTL `WALLET_CHALLENGE_TTL_SECONDS`.                                                                                                   |
| POST   | `/businesses/:businessId/wallets/verify`     | `{ challengeId, message, signature }`. Re-verifies every SIWE field, consumes the challenge atomically **before** creating the wallet → `201 WalletDto`. Replay → `409 WALLET_CHALLENGE_USED`; expired → `422 WALLET_CHALLENGE_EXPIRED`; address already linked → `409 WALLET_ALREADY_LINKED`. |
| GET    | `/businesses/:businessId/wallets`            | `page`,`limit` → `200` + meta. Active and revoked links are listed; `status` distinguishes them.                                                                                                                                                                                               |
| DELETE | `/businesses/:businessId/wallets/:walletId`  | Soft revoke → `200 WalletDto` with `status: REVOKED`. Revoked links cannot be reused for new invoices.                                                                                                                                                                                         |

Dedicated limiter: `RATE_LIMIT_WALLET_CHALLENGE_MAX` per client for challenge creation and
`RATE_LIMIT_WALLET_VERIFY_MAX` for verification.

---

## Phase Two — invoices _(auth; CSRF on mutations; membership-first)_

`InvoiceDto { id, publicId, status, description, customerName, customerEmail, chainId,
tokenAddress, tokenSymbol, tokenDecimals, amountBaseUnits, contentHash, hashVersion, createdAt,
expiresAt, txHash, paidAt, confirmations, verificationUrl }`
`status ∈ PENDING | PAID | EXPIRED | CANCELLED` (`DRAFT` is not used: creation issues directly).

| Method | Path                                                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/businesses/:businessId/invoices`                   | `{ merchantWalletId, description, amountBaseUnits, customerName?, customerEmail?, expiresInDays? }` → `201 InvoiceDto`. `amountBaseUnits` is a positive base-10 integer string in token base units; zero, negative, decimals, exponents, signs and leading zeros are rejected. Wallet must be an active link of this business and chain. Content is frozen and hashed (RFC 8785 + SHA-256, `hashVersion: 1`). A second `PENDING` invoice with the same recipient, chain, token contract, and exact amount → `409 INVOICE_DUPLICATE_PAYMENT`; a partial unique index enforces this even under concurrent creation. |
| GET    | `/businesses/:businessId/invoices`                   | `page`,`limit`,`status?` → `200` + meta.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| GET    | `/businesses/:businessId/invoices/:invoiceId`        | → `200 InvoiceDetailDto` = `InvoiceDto` + `events[]` + `transactions[]` (chain evidence).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| POST   | `/businesses/:businessId/invoices/:invoiceId/cancel` | `PENDING` → `CANCELLED`, appends an event. Second cancel or any non-PENDING state → `409 INVOICE_INVALID_STATE`. Immutable content edits → `409 INVOICE_IMMUTABLE`.                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Invoices are created `PENDING`; there is no separate `issue` flag or endpoint. The server
applies `INVOICE_DEFAULT_EXPIRY_DAYS` when `expiresInDays` is omitted. `PAID` is set **only**
by the payment watcher from confirmed on-chain evidence — never by submission, by the client,
or by any HTTP endpoint. Dedicated limiter: `RATE_LIMIT_INVOICE_CREATE_MAX`.

### Chain transaction evidence

`ChainTransactionDto { id, chainId, txHash, logIndex, fromAddress, toAddress, amountBaseUnits,
blockNumber, confirmations, state, observedAt, confirmedAt }`
`state ∈ SUBMITTED | CONFIRMED | FAILED | REORGED`. `blockNumber` is a decimal string.

---

## Phase Two — public verification _(anonymous)_

### `GET /public/network`

Serves non-secret network metadata so the SPA never hardcodes QDay values.
`{ chainId, chainName, rpcUrl, explorerUrl, tokenAddress, tokenSymbol, tokenDecimals,
confirmationsRequired }`. `Cache-Control: public, max-age=300`.

### `GET /public/invoices/:publicId`

Allow-listed payload only (design §4.3): `{ publicId, status, amountBaseUnits, tokenSymbol,
tokenDecimals, chainId, recipientAddress, contentHash, issuer: { businessName }, createdAt,
expiresAt, paidAt, txHash }`. `recipientAddress` is the EIP-55 address frozen on the invoice's
original verified wallet, so a revoked-and-relinked wallet cannot redirect an already-issued
invoice; if that wallet is not on the invoice chain the endpoint fails closed with
`409 INVOICE_RECIPIENT_UNAVAILABLE`. Customer name/email, internal IDs, membership data, the
internal wallet ID, description, and `hashVersion` are **never** serialized. Unknown or
malformed identifiers return `404 NOT_FOUND` / `422 VALIDATION_ERROR`. Two dedicated limiters
apply: per IP (`RATE_LIMIT_PUBLIC_VERIFY_MAX`) and per public ID
(`RATE_LIMIT_PUBLIC_VERIFY_ID_MAX`).

---

## Payment watcher _(separate read-only process)_

`npm run worker:payments -w server` starts the watcher only when `QDAY_WATCHER_ENABLED=true`;
otherwise it logs that it is disabled and exits. It issues read calls only (`eth_chainId`,
`eth_blockNumber`, `eth_getBlockByNumber`, `eth_getLogs`, `eth_getTransactionReceipt`,
`eth_call`, `eth_getCode`) and never signs or sends transactions.

Startup verification refuses to process events unless the RPC reports `QDAY_CHAIN_ID`, the
configured token address has contract code, and `symbol()`/`decimals()` match
`QDAY_TOKEN_SYMBOL`/`QDAY_TOKEN_DECIMALS`. Transfers are matched by recipient wallet, token,
exact base-unit amount, and open `PENDING` state. Matching is deliberately fail-closed: a
transfer must match exactly **one** open invoice. Zero matches or multiple matches are written
to `UnmatchedTransfer` (`reason: NO_MATCH | AMBIGUOUS`, unique on
`(chainId, txHash, logIndex)`, with candidate invoice IDs for review) and are never assigned
automatically — not even if a later scan would make the match unique. A transfer is recorded as
`SUBMITTED` first; the invoice becomes `PAID` only after `QDAY_CONFIRMATIONS_REQUIRED`
confirmations. Duplicate `(chainId, txHash, logIndex)` observations are idempotent. Reorged
blocks revert `PAID` to `PENDING` and append `PAYMENT_REORG_REVIEW`; an observed transfer keeps
its original invoice link and is never re-derived on rescan. Overdue invoices with an
unconfirmed transfer stay `PENDING` for review; other overdue invoices become `EXPIRED`.
Expired or cancelled invoices can never be marked `PAID`. RPC failures are retried with
backoff and never change invoice state.

---

## Pagination

`page ≥ 1` (default 1, max 10000), `limit 1–100` (default 20). `meta { page, limit, total,
totalPages }`. Ordering is stable (`createdAt`, `id`). Bounded `take`. Extra query keys are
rejected on the server's strict schemas where applicable.

## Headers & security

`Cache-Control: no-store` on `/api/v1`. Helmet: strict CSP `default-src 'none'`,
`frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`,
`Permissions-Policy`, HSTS in prod, `x-powered-by` off. No CORS headers (same origin;
Vite proxy in dev).

## DTO safety

Explicit mappers. Never serialized: `passwordHash`, `tokenHash`, `usedAt` internals, session
token material. `ip`/`userAgent` appear only on the caller's own sessions.
