# Architecture

PayProof Phase One is a three-package npm-workspaces monorepo with a strictly layered API.

```
shared/  ──types + Zod contracts──▶  server/  ──HTTP/JSON──▶  client/
```

No package reaches around a layer: the client never touches Prisma or SQL; the server never
imports React; both sides share a single source of truth for wire shapes and validation.

---

## 1. `@payproof/shared`

- `src/constants.ts` — domain vocabulary (`Role`, `VerificationStatus`, `ActivityType`,
  labels, `BUSINESS_EDIT_ROLES`). These strings match Prisma enums exactly; integration tests
  assert the contract.
- `src/schemas.ts` — Zod 4 schemas used **identically** on the client (form resolvers) and the
  server (request validation). `z.strictObject` rejects unknown keys. Optional business fields
  accept `""` and `null` and are normalized to `null` ("clear this field").
- `src/types.ts` — DTOs. Dates are ISO-8601 strings; `passwordHash` and `tokenHash` are not
  part of any public shape.
- Compiled to `dist/` and consumed as a real package; `npm run verify` builds it first.

## 2. `@payproof/server`

Express 5, ESM (`NodeNext`, `.js` suffixes on relative imports), Prisma 7 with
`@prisma/adapter-pg` (`pg` pool), PostgreSQL.

### Request pipeline (`app.ts`)

```
Helmet → security headers → requestContext (correlation id)
→ express.json(100kb, strict) → cookieParser
→ /api/v1/health                       (unauthenticated, exempt from limiter)
→ Cache-Control: no-store
→ apiRateLimit (per IP, bounded memory)
→ csrfProtection (Origin/Referer + signed double-submit on mutations)
→ routers
→ notFoundHandler → errorHandler
```

Order is deliberate. Errors thrown anywhere are funnelled to one boundary that emits
`{ error: { code, message, correlationId, details? } }`. Unknown exceptions become a generic
500; no internal message leaks.

### Modules

```
src/modules/<name>/<name>.routes.ts       Express router, thin
src/modules/<name>/<name>.service.ts      use-cases + Prisma, explicit field picking
src/modules/businesses/businesses.authorization.ts
src/modules/activity/activity.service.ts  security event trail
src/modules/wallets/                      SIWE challenge/verify, list, soft revoke
src/modules/invoices/                     frozen content, hash, lifecycle, chain evidence
src/modules/public-invoices/              allow-listed anonymous verification
src/modules/public-config/                non-secret QDay network metadata
src/modules/payments/                     read-only QDay watcher + system jobs
src/modules/payments/payments.worker.ts   separate `worker:payments` entry
```

### Auth (`modules/auth`)

- **Register:** strict schema; **Argon2id 19 MiB / t=2 / p=1**; unique email; generic 201;
  no auto-login; concurrent-duplicate race collapses to the same response. A notice email is
  sent when the address already exists (not distinguishable in the response).
- **Login:** single `WHERE email` query; **dummy Argon2 verification when no account exists**
  so timing does not reveal registration; identical 401 for wrong password; opportunistic
  rehash when stored parameters are below policy; per-IP **and** per-account rate limiting
  (`check` before verify); session **rotation** inside a transaction; `lastUsedAt` write
  throttled to once/minute.
- **Session:** opaque 32-byte token; only **SHA-256 digest** in `Session.tokenHash`;
  **7-day absolute** (`expiresAt`, DB) + **24-hour idle** (`lastUsedAt`, code); expired rows
  deleted; **max 10 sessions/user** (excess pruned); HttpOnly + SameSite=Lax + Secure(prod) +
  `Path=/`.
- **Logout:** deletes the server-side record; cookie cleared.
- **Password change:** re-authenticate; reject reuse; **`passwordChangedAt` bumped**; every
  session destroyed; fresh session issued to the caller; CSRF token unaffected.
- **Password reset:** opaque token; only hash stored; **60-minute TTL**; **single-use** claimed
  atomically (`UPDATE … WHERE usedAt IS NULL` inside a transaction); previous unused tokens
  invalidated; **all sessions revoked**; **identical response** for unknown email; per-IP and
  per-account limits; never logged. Dev mailer writes `.eml` to `.local/mail-outbox`.
- **Session management:** list own sessions (no token hashes), `current` flag, revoke any of
  your own sessions, 404 for another user's id; revoking the current session clears the cookie.
- **Activity:** security-relevant events written to `ActivityEvent`. Failure to write is
  logged, never fails the user request.

### CSRF (`middleware/csrf.ts`)

Signed double-submit. `GET /auth/csrf` issues `<nonce>.<HMAC-SHA256(nonce, CSRF_SECRET)>`;
returns it in the body **and** sets an **HttpOnly** cookie. Every mutating `/api/v1` request
must (a) have `Origin` (or `Referer`) equal to `APP_ORIGIN`, and (b) send `X-CSRF-Token`
exactly matching the cookie, with the HMAC verified and `timingSafeEqual`. Token verification
is `isValidCsrfToken`. Safe methods skip the check. The client holds the token **in memory
only**, refetches it, and transparently replays once on `CSRF_INVALID`.

### Authorization (`modules/businesses/businesses.authorization.ts`)

`requireBusinessMembership(userId, businessId)` re-reads membership from the database on every
request; **non-members get 404**. `requireBusinessRole` returns **403** for members whose role
is not in `BUSINESS_EDIT_ROLES` (`OWNER`, `ADMIN`; `MEMBER` is read-only). Client-supplied
role/owner/business fields are never consulted. Role changes are not exposed in Phase One.

### Data model (`server/prisma/schema.prisma`)

UUID PKs · `User`, `Session`, `PasswordResetToken`, `Business`, `BusinessMember`, `ActivityEvent`
· enums `Role`, `VerificationStatus`, `ActivityType` · `@@unique(userId, businessId)` ·
unique email, `tokenHash`, `slug` · indexes on every FK plus the query paths used by the code
(`Session(userId)`, `(expiresAt)`, `PasswordResetToken(userId, expiresAt)`,
`BusinessMember(businessId, role)`, `ActivityEvent(userId, createdAt)`, …) · `onDelete:
Cascade` for owned rows · `SetNull` for activity↔business. Migrations are committed;
**nothing auto-generates or auto-seeds**.

### Prisma specifics (documented deviation)

`schema.prisma` and migrations live in `server/prisma` rather than `prisma/`. Generator
`prisma-client`, `moduleFormat = "esm"`, output `server/src/generated/prisma` (gitignored,
excluded from lint). Datasource URL comes only from `prisma.config.ts` reading `DATABASE_URL`;
no credential is in the schema. Generated client imports: `…/client.js`, enums `…/enums.js`,
types `…/models.js`.

### Configuration (`config/env.ts`)

One Zod-validated parse of `process.env` at import time; **no fallback secrets**; production
requires `COOKIE_SECURE=true`, HTTPS `APP_ORIGIN`, `SMTP_URL`, `MAIL_FROM`. Failure exits
non-zero with the offending keys named. `.env` is loaded (repo root or `server/`) without
overriding real environment variables.

### Logging (`lib/logger.ts`)

Pino JSON. Redaction list covers cookies, auth headers, CSRF header, `password`,
`currentPassword`, `newPassword`, `token`, `tokenHash`, `passwordHash`, `resetUrl`. Request
logging records method/path/status/duration/correlationId — **no bodies, no query strings, no
tokens**. Password-reset tokens are never logged; the dev mailer writes them only to
`.local/mail-outbox`.

### Rate limiting (`lib/rate-limit.ts`)

Fixed-window, bounded `Map`, expired-key pruning, insertion-order eviction, `Retry-After`.
Per-IP and per-account on auth endpoints; global per-IP on `/api/v1`; health exempt; login
success resets the account counter. Phase Two adds dedicated buckets for wallet challenges,
wallet verification, invoice creation, and public verification (per IP **and** per public ID).
**Single-process**; multi-node deployments must back this with Redis. (Documented, not
silently skipped.)

## 3. `@payproof/client`

React 19 + Vite + TS strict + Tailwind 4. React Router 7, TanStack Query 5, RHF 7 + Zod
resolvers against the **same** shared schemas.

### Routes

```
/                    landing (public)
/login /register     auth
/forgot-password     enumeration-safe request
/reset-password      ?token=…
/privacy /terms      placeholders (Phase One; not legal advice)
/app                 ProtectedRoute + AppLayout (<Outlet/>)
/app/business        profile
/app/business/settings  edit (OWNER/ADMIN; read-only notice for MEMBER)
/app/business/team   read-only members
/app/account         profile
/app/security        change password + active sessions
/app/wallets         link / list / revoke merchant wallets
/app/invoices        list + create invoices
/app/invoices/:id    invoice detail, events, chain evidence
/verify/:publicId    anonymous allow-listed verification
*                    404
```

Route-level code splitting (`React.lazy`); single outer `Suspense`; `ScrollToTop`;
`ProtectedRoute` redirects anonymous → `/login` with `state.from`, preserves it, spinner while
loading; `aria-live` toasts; native `<dialog>`; visible focus; skip link; mobile drawer.

### Client security

No token, secret, or session data in `localStorage`/`sessionStorage`. CSRF token in **memory**
only; cookies HttpOnly. `fetch(credentials: "same-origin")`. Consistent `ApiError`. No
`dangerouslySetInnerHTML`. React escaping everywhere. No CORS exception (same-origin proxy).

### Design

Quiet premium fintech. Warm off-white `#f7f5f0`, navy `#0e1b2a`, blue `#2456d6`, system fonts,
hairlines, soft shadows. No gradients/blobs/illustrations. Signature **proof rail** motif on
public + dashboard + landing. Phase boundaries labelled honestly ("Phase Two", "Planned",
no fake numbers, no mocked data).

## 4. Testing

**Server** — Vitest + Supertest against a real `payproof_test` database; committed migrations
applied in `globalSetup`; `fileParallelism: false`; tables truncated per test; rate limits
reset; CSRF flow exercised end-to-end; reset tokens read from the dev outbox. Suites: health,
auth, csrf, businesses, dashboard, password-reset, users, wallets, invoices, public invoices,
public config, hardening (dedicated limiters), and the payment watcher with a fake chain
(confirmations, reorgs, failed receipts, duplicates, RPC failures, config mismatch, expiry,
ambiguity, cursor). An opt-in `payments.live.test.ts` reads the real QDay testnet only when
`QDAY_LIVE_TEST=1`.

**Client** — Vitest + React Testing Library + jsdom; `@testing-library/jest-dom`; mocked
network at the module boundary; accessible queries; `userEvent`. Suites: Button, format,
LoginPage, ProtectedRoute, DashboardPage.

**Type safety** — `tsc` strict + `noUncheckedIndexedAccess` in all three packages; client
`tsc` before `vite build`; no `any` in source; `no-explicit-any` enforced.

## 5. Deployment shape (not executed)

```
migrate deploy → build shared → build server → build client → start server
serve client/dist statically behind a TLS reverse proxy (same origin)
TRUST_PROXY=1, COOKIE_SECURE=true, APP_ORIGIN=https://…, SMTP_URL=…, CSRF_SECRET=…
```

Single API process in Phase One; move rate limiting to Redis and sessions remain in PostgreSQL.

## Known Phase-One limits

- Team invitation / role-change / removal endpoints are **not** implemented (read-only team
  listing); recorded as Phase Two.
- The payment watcher is read-only and testnet-only; it never signs, sends, or holds funds.
  It is disabled unless `QDAY_WATCHER_ENABLED=true` and refuses to run if the RPC chain ID or
  token metadata disagrees with configuration.
- No smart contracts are deployed; no card data is handled; no funds move.
- Rate limiting is in-process.
- `verificationStatus` is not client-writable and is always `NOT_STARTED`.
