# PayProof — Phase One

Smart invoice verification, built in stages. Phase One ships the foundation: trustworthy
accounts, business identities, role-based access, and a dashboard backed entirely by real
PostgreSQL data. No blockchain, wallets, smart contracts, signed invoices, public verification
API, card data, mocked authentication, mocked persistence, or debug endpoints.

**Stack:** React 19 + TypeScript + Vite + Tailwind 4 + React Router + TanStack Query +
React Hook Form + Zod 4 (client) · Node 22+ + Express 5 + Prisma 7 + PostgreSQL 17 (server) ·
npm workspaces (`shared`, `server`, `client`).

---

## Prerequisites

- **Node.js ≥ 22.22** (`engines` enforces this; the repo is developed on Node 26)
- **npm ≥ 10**
- **Java ≥ 17** for the embedded PostgreSQL provisioning script, _or_ any reachable
  PostgreSQL 17 server (set `DATABASE_URL` / `TEST_DATABASE_URL` accordingly)

## First-time setup

```bash
npm install

# 1. Start a local PostgreSQL 17 instance without root (downloads a Zonky binary
#    jar into .local/pg-dist; see .local/pgdata for data). Skip if you already
#    have PostgreSQL and correct DATABASE_URL values.
npm run db:setup

# 2. Create the development and test databases.
node scripts/create-databases.mjs

# 3. Generate the Prisma client and apply the committed migrations.
npm run db:generate
npm run db:deploy
```

`.env` is created by you from `.env.example`. **`CSRF_SECRET` is required** — there is no
fallback and the process refuses to boot without it. Generate one with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

## Local PostgreSQL lifecycle

```bash
npm run db:start      # start .local/pg-dist on 127.0.0.1:55432
npm run db:status     # report whether it is accepting connections
npm run db:stop       # stop it
npm run db:setup      # provision + start + create databases
```

The instance uses trust auth on `127.0.0.1`, superuser `payproof`, port `55432`. Data lives in
`.local/pgdata` (gitignored). Nothing is written outside `.local`.

## Development

```bash
npm run dev           # builds @payproof/shared, starts API on :4000 and Vite on :5173
npm run dev:server
npm run dev:client
```

The Vite dev server proxies `/api` → `http://127.0.0.1:4000`, so session and CSRF cookies are
same-origin. No CORS exception is added.

- SPA: <http://localhost:5173>
- API: <http://127.0.0.1:4000/api/v1>
- Health: `GET /api/v1/health`

**Password reset in development:** email is written as RFC-822 `.eml` files to
`.local/mail-outbox`. Nothing sensitive is logged. Production requires `SMTP_URL` + `MAIL_FROM`.

## Verification

```bash
npm run verify        # typecheck → lint → test → build
npm run typecheck
npm run lint
npm run test          # server integration suite + client unit suite
npm run format:check
```

Server integration tests need PostgreSQL running and `TEST_DATABASE_URL` pointing at
`payproof_test`. The suite applies committed migrations to that database before running
(`tests/global-setup.ts`). See [docs/architecture.md](docs/architecture.md) and
[docs/api-specification.md](docs/api-specification.md).

## Scripts

| Script              | Purpose                                             |
| ------------------- | --------------------------------------------------- |
| `npm run build`     | Build shared, server, client                        |
| `npm start`         | Run the built API from `server/dist`                |
| `npm run db:deploy` | Apply migrations (production-safe `migrate deploy`) |
| `npm run db:reset`  | Destructive reset of the development database       |

## Environment

All variables are documented in [`.env.example`](.env.example). The server validates its
environment with Zod at boot and exits non-zero with a precise message when a value is missing
or malformed. In production it additionally requires `COOKIE_SECURE=true`, an HTTPS
`APP_ORIGIN`, and SMTP settings.

## Repository layout

```
agent/
├─ shared/           @payproof/shared — Zod contracts + DTOs consumed by both sides
├─ server/           @payproof/server — Express API
│  ├─ prisma/        schema + migrations + prisma.config.ts   (documented deviation from docs/)
│  └─ src/           modules/{auth,users,businesses,dashboard,health,activity}
│                    middleware, lib, utils, generated/ (Prisma client output; gitignored)
├─ client/           @payproof/client — Vite SPA
├─ scripts/          db.mjs, create-databases.mjs, dev.mjs
└─ .local/           PostgreSQL binaries, data, mail outbox (gitignored)
```

`shared` is compiled to `shared/dist` and consumed as a workspace package; `npm run dev` builds
it once, and `npm run test`/`npm run verify` build it before running.

## Security posture (summary)

Argon2id (19 MiB, t=2, p=1) · opaque 32-byte session tokens, SHA-256 at rest, 7-day absolute /
24-hour idle, rotated on login and password change, max 10 per account · server-side sessions ·
HttpOnly + SameSite=Lax + Secure (prod) cookies · signed double-submit CSRF + strict Origin on
every mutation · per-IP and per-account rate limiting · enumeration-safe registration, login,
and reset · per-object authorization returning **404** to non-members and **403** to insufficient
roles · Zod at every trust boundary · explicit response mappers (no `passwordHash`/`tokenHash`
leaves the API) · structured logs with secret redaction · security headers via Helmet.

See `SECURITY.md`, `docs/architecture.md`, and `docs/api-specification.md`.
