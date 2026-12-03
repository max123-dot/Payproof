# API specification — PayProof Phase One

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

Everything is read from PostgreSQL. `wallets`/`invoices` are honest **counts of zero**;
nothing is fabricated.

```jsonc
{
  "data": {
    "user": { "id": "…", "email": "…", "fullName": "…", "createdAt": "…", "updatedAt": "…" },
    "business": { /* BusinessDto */ } | null,
    "stats": { "wallets": 0, "invoices": 0, "members": 1 },
    "profileCompletion": { "completed": 2, "total": 4, "percent": 50, "missing": ["website", "contactEmail"] },
    "recentActivity": [ { "id": "…", "type": "USER_LOGGED_IN", "summary": "Signed in",
                          "businessId": null, "createdAt": "…" } ],   // ≤ 8, user-scoped
    "securityNotices": [ { "id": "…", "severity": "info|warning", "message": "…" } ]
  }
}
```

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
