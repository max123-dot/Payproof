# SECURITY.md

**Project:** PayProof — Smart Invoice Verification
**Scope:** All code in this repository, every environment, every contributor.
**Status:** Mandatory. Non-negotiable. Blocks merge on violation.

This document is the security contract for PayProof. PayProof handles business
identity, invoices, payment trust signals and — in later phases — cryptographic
keys and wallet authority. A defect here is not a bug, it is a liability. Treat
every rule below as a release gate, not a suggestion.

---

## 0. Threat model (read this before designing anything)

PayProof's assets, in order of value:

1. **Invoice integrity** — a forged or altered invoice must be detectable.
2. **Business identity** — a business must not be impersonable.
3. **Wallet authority** — an unauthorized party must never act for a business.
4. **Account credentials and sessions** — compromise grants 1–3.
5. **Tenant isolation** — one business must never read another's data.

Primary adversaries:

| Adversary                            | Capability                            | Primary defence                               |
| ------------------------------------ | ------------------------------------- | --------------------------------------------- |
| Anonymous internet attacker          | Scans, credential stuffing, injection | Rate limits, validation, hardened auth        |
| Authenticated tenant (insider abuse) | Valid session, guesses IDs            | Server-side authorization on every object     |
| Malicious integrator                 | Calls the public API                  | Scoped keys, quotas, no trust in client input |
| Compromised dependency               | Runs code at build/run time           | Pinned versions, audit, no postinstall trust  |

**Standing assumption:** every request is hostile until authenticated, and every
authenticated request is _still_ hostile until authorized against the specific
object it touches. There is no "internal" traffic.

---

## 1. Secrets and configuration

1. **Never commit a secret.** No passwords, tokens, private keys, connection
   strings with credentials, or `.env` files. `.gitignore` covers `.env*` except
   `.env.example`.
2. `.env.example` contains **names and safe placeholders only**, never real
   values, and is updated whenever a new variable is introduced.
3. All configuration is read through **one validated config module** at process
   start (Zod-parsed `process.env`). The process must **fail fast and loudly**
   if a required variable is missing or malformed. Never fall back to a default
   secret.
4. Required production secrets (session signing key, database URL, etc.) must be
   at least 32 bytes of CSPRNG output. Never derive them from a human phrase.
5. Secrets are never logged, never returned in API responses, never included in
   error payloads, and never embedded in the client bundle. Anything in
   `client/` is public — assume it is on GitHub.
6. Rotate any secret that has ever been committed, pasted into a chat, or written
   to a log. Rotation is not optional because the exposure "looked local".

---

## 2. Authentication

### 2.1 Passwords

- Hash with **Argon2id** (`argon2` package). Parameters: memory ≥ 19456 KiB
  (19 MiB), iterations ≥ 2, parallelism 1 — the OWASP baseline. Tune upward only
  with a measured login latency budget recorded in `TIME_SPACE_COMPLEXITY.md`.
- Never hash with MD5, SHA-1, SHA-256 alone, or unsalted anything.
- Enforce a minimum length of **12 characters**. Do **not** impose composition
  rules (no "must contain a symbol"), and do **not** silently truncate.
- Reject passwords appearing in a known-breach corpus if a check is available;
  otherwise document the gap rather than pretending it is covered.
- Rehash on successful login when the stored parameters are below current policy.

### 2.2 Registration and enumeration

- Registration must not reveal whether an email already exists. Return the same
  shape and status as a successful registration, and surface the conflict only
  through the email channel.
- Login must return **one generic failure message** for unknown email, wrong
  password, and locked account. Response timing must not distinguish them —
  always run a dummy hash verification when the user is not found.
- Password reset: always respond "if that account exists, an email was sent".
  Reset tokens must be single-use, ≥ 32 bytes, stored **hashed**, and expire in
  ≤ 60 minutes.

### 2.3 Sessions

- Sessions are server-side records. The cookie carries an opaque, high-entropy
  session identifier — **never** user data, roles, or a JWT that the client can
  decode and trust.
- Cookie flags, all of them, always:
  `HttpOnly; Secure; SameSite=Lax; Path=/`
  (`SameSite=Strict` for the session cookie if no cross-site flows are needed).
- Session ID must be **rotated on login** and on privilege change. Destroy the
  old record, do not merely overwrite the cookie.
- Absolute lifetime ≤ 7 days, idle timeout ≤ 24 hours. Logout destroys the
  server-side record, not just the cookie.
- **Never store access tokens, refresh tokens, or session identifiers in
  `localStorage` or `sessionStorage`.** No exceptions.

### 2.4 CSRF

Any state-changing request authenticated by a cookie requires CSRF defence:

- Primary: `SameSite` cookies.
- Secondary, mandatory for all `POST`/`PATCH`/`PUT`/`DELETE`: a synchronizer
  token or double-submit token validated server-side.
- Never accept state changes over `GET`.
- Reject requests with `Origin`/`Referer` that do not match the configured
  application origin.

### 2.5 Brute force and abuse

- Rate limit login by **IP and by account identifier** (both, independently).
  Suggested: 10 attempts / 15 min / IP; 5 failures / 15 min / account, with
  exponential backoff.
- Rate limit registration, password reset, and any endpoint that sends email.
- Return `429` with `Retry-After`. Do not disclose remaining attempt counts for
  unknown accounts.

---

## 3. Authorization (the highest-risk area)

1. **Authorization is server-side and per-object.** Hiding a button is not
   authorization. Filtering a list in the browser is not authorization.
2. Every business-scoped handler must resolve the caller's membership **from the
   database** for the specific business ID in the request, then check the role
   required by the operation. Never trust a `businessId`, `userId`, `role`, or
   `ownerId` supplied by the client.
3. **A resource must never be readable because its ID is known.** Non-members get
   `404`, not `403` — do not confirm existence to unauthorized callers.
4. Enforce the role matrix explicitly:

   | Operation                | OWNER | ADMIN | MEMBER |
   | ------------------------ | ----- | ----- | ------ |
   | View business            | ✅    | ✅    | ✅     |
   | Update business profile  | ✅    | ✅    | ❌     |
   | Manage members           | ✅    | ✅    | ❌     |
   | Transfer ownership       | ✅    | ❌    | ❌     |
   | Delete business          | ✅    | ❌    | ❌     |
   | Manage wallets (Phase 2) | ✅    | ❌    | ❌     |

   Any deviation requires a documented decision, not an inline `if`.

5. Centralize the check in a single reusable authorization helper. Duplicated
   authorization logic is how bypasses appear.
6. Prefer deny-by-default: a route with no explicit authorization declaration
   must not be reachable. Make the default fail closed.

---

## 4. Input handling and validation

1. **Zod at every trust boundary**: HTTP body, query, params, headers used in
   logic, and any external API response. Validate on the client for UX; validate
   again on the server because the client is not trusted.
2. Reject unknown keys on request bodies (`strict()` / `.strip()` deliberately
   chosen, never accidentally) to prevent mass-assignment.
3. **Never pass a validated object straight into an ORM write.** Pick allowed
   fields explicitly. `prisma.user.update({ data: req.body })` is forbidden.
4. Bound every input: max string lengths, max array lengths, max pagination
   `limit` (≤ 100), numeric ranges.
5. Normalize email addresses (trim, lowercase) before uniqueness checks.
6. Never interpolate user input into SQL, shell, file paths, or URLs. Prisma
   parameterizes; raw queries require explicit justification and `Prisma.sql`
   tagged templates.
7. Treat all rendered user content as hostile: React escapes by default —
   **never** use `dangerouslySetInnerHTML` without a documented sanitiser.

---

## 5. Transport, headers, and the browser

- HTTPS only in every non-local environment. Redirect HTTP; send HSTS
  (`max-age=31536000; includeSubDomains`).
- Set, at minimum: `Content-Security-Policy` (no `unsafe-inline` for scripts),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `X-Frame-Options: DENY` (or CSP `frame-ancestors 'none'`), and
  `Permissions-Policy` denying camera/microphone/geolocation.
- CORS: explicit allowlist of origins. Never `origin: true` with
  `credentials: true` in production. Never wildcard with credentials.
- No secrets or internal identifiers in URLs — URLs leak via referrers, logs and
  browser history.

---

## 6. Errors, logging, and data exposure

1. **Never silently ignore an error.** No empty `catch {}`, no `.catch(() => {})`,
   no `catch (e) { return null }`. Every failure is handled or propagated.
2. Client-facing errors are generic: a stable error code, a safe human message,
   and a correlation ID. Stack traces, ORM messages, SQL, and internal paths stay
   server-side.
3. Log security-relevant events: login success/failure, logout, password change,
   authorization denial, role change, business creation. Include actor, action,
   target, result, IP, timestamp.
4. **Never log** passwords, tokens, session IDs, full request bodies containing
   credentials, or full card/payment data. Redact at the logger level, not at
   each call site.
5. API responses return only fields the caller needs. Never serialize a Prisma
   record directly — `passwordHash` leaks that way. Use explicit response
   mappers/DTOs.
6. Do not leak existence through differential responses: 404 vs 403, differing
   validation errors, or distinct timing.

---

## 7. Database

- Least privilege: the application's database role is not a superuser and owns
  no schema beyond what it needs.
- Foreign keys and unique constraints are mandatory, not optional polish.
  Referential integrity is a security control.
- Multi-step writes that must be atomic (e.g. create business + owner
  membership) **must** run in a transaction.
- Migrations are reviewed like code. A migration that drops or rewrites a column
  requires a backup and an explicit note in the PR.
- Backups exist, are encrypted, and are **restore-tested** — an untested backup
  is a rumour.

---

## 8. Dependencies and supply chain

1. Before adding any package: check last publish date, open critical advisories,
   maintainer count, and whether the standard library or an existing dependency
   already covers it. Record the decision in the PR.
2. Lockfiles are committed. CI installs from the lockfile (`npm ci`), never
   `npm install`.
3. `npm audit` runs in CI. **No unresolved critical or high** advisories at
   release. Medium findings are triaged and documented.
4. Review `postinstall` scripts in new dependencies. Do not blanket-disable
   scripts without understanding what breaks.
5. Do not add a dependency for something achievable in ~30 lines of clear code.
   Do not hand-roll cryptography, auth, or parsing that a maintained library
   already solves correctly.

### Recorded exception (2026-12-04)

`npm audit` reports one high advisory, GHSA-7589-6fvf-x4pw (ReDoS in
`effect`'s `Schema.TemplateLiteral`), reached only through
`prisma@7.10.1 → @prisma/config → effect@3.20.0`. There is no patched 3.x
release, and the suggested fix downgrades Prisma to 6.x, which is a breaking
change we will not take.

Accepted because: `effect` is used by the Prisma **CLI** to parse our own
schema at build time; the API process never imports it at runtime, and no
user-supplied template literal reaches it. Exploitation would require an
attacker who can already edit `schema.prisma`.

Revisit when Prisma ships a release with a patched `effect`, or before any
change that lets external input influence schema/config generation. Tracked
in the release checklist; this exception does not extend to runtime
dependencies.

---

## 9. Phase One prohibitions

Explicitly forbidden until the relevant phase begins:

- Any blockchain, wallet, or smart-contract call.
- Generating, storing, or transmitting private keys.
- Storing payment card data in any form.
- "Temporary" auth bypasses, seeded admin accounts, or debug endpoints left
  reachable.
- Mocked authentication, mocked authorization, or mocked persistence presented
  as working functionality.
- `TODO`-guarded security checks.

---

## 10. Reporting and remediation

- A suspected vulnerability is reported immediately and privately to the
  maintainer — never in a public issue, never in a chat transcript.
- Severity is assigned by impact on the threat model in §0, not by ease of fix.
- Fixes for high/critical issues ship with a regression test that fails without
  the fix.
- If a secret was exposed, rotate first, then investigate. Order matters.

---

## 11. Pre-merge security checklist

Copy into the PR description and answer every line.

- [ ] No secrets, keys, or credentials added to the diff.
- [ ] All new input validated server-side with Zod; no raw body passed to the ORM.
- [ ] Every new route declares authentication **and** authorization explicitly.
- [ ] Object access verified against the database, not against client input.
- [ ] New errors handled; no swallowed exceptions; no stack traces to clients.
- [ ] Responses use explicit mappers; no `passwordHash` or internal IDs leak.
- [ ] Rate limiting applied to any new unauthenticated or email-sending endpoint.
- [ ] Logs redact credentials and tokens.
- [ ] `npm audit` clean of critical/high.
- [ ] Tests cover the unauthorized path, not just the happy path.

**A PR that cannot tick every box does not merge.**
