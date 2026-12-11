# PayProof

Smart invoice verification for merchants and their customers. A merchant links a business wallet, issues an invoice, and shares a public payment link. The customer pays the exact ERC-20 amount in tUSD8 from their own wallet, and a read-only backend watcher matches the on-chain transfer to the invoice, tracks confirmations, and only then marks it **PAID**.

Phase One built the foundation: trustworthy accounts, business identities, role-based access, and a dashboard backed entirely by real PostgreSQL data. Phase Two adds wallet linking (SIWE), invoice lifecycle, public verification, and the QDay Aevum payment watcher. No mocked authentication, mocked persistence, or debug endpoints.

**Stack:** React 19 + TypeScript + Vite + Tailwind 4 + React Router + TanStack Query + React Hook Form + Zod 4 (client) · Node 22+ + Express 5 + Prisma 7 + PostgreSQL 17 (server) · viem (server-side chain reads and client-side ABI encoding) · npm workspaces (`shared`, `server`, `client`).

![PayProof landing page](docs/images/landing.png)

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

### Payment watcher (separate process)

The API never starts the watcher. Run it in its own terminal:

```bash
QDAY_WATCHER_ENABLED=true npm run worker:payments -w server
```

It polls QDay Aevum testnet (chain 44005), reads `Transfer` logs for the tUSD8 contract, matches
them to exactly one open invoice by recipient, token, and exact base-unit amount, and records
`ChainTransaction` evidence. Only a receipt-verified transfer with `QDAY_CONFIRMATIONS_REQUIRED`
confirmations can mark an invoice PAID. Ambiguous or unmatched transfers are stored as
`UnmatchedTransfer` evidence and are never auto-assigned. QDay's RPC caps `eth_getLogs` at 1000
blocks, so the watcher scans in sequential ≤1000-block batches and only advances its cursor after
every batch succeeds.

**Password reset in development:** email is written as RFC-822 `.eml` files to
`.local/mail-outbox`. Nothing sensitive is logged. Production requires `SMTP_URL` + `MAIL_FROM`.

## Verification

```bash
npm run verify        # typecheck → lint → test → build
npm run typecheck
npm run lint
npm run test          # script tests + server integration suite + client unit suite
npm run format:check
```

Run the suites through these npm scripts (from `agent/`), not an ad-hoc `npx vitest` from the
repository root: only the workspace configs point the server suite at `TEST_DATABASE_URL`.
Server integration tests need PostgreSQL running and `TEST_DATABASE_URL` pointing at
`payproof_test`. The suite applies committed migrations to that database before running
(`tests/global-setup.ts`) and truncates it between tests; it refuses to truncate a database
whose name does not end in `_test`. See [docs/architecture.md](docs/architecture.md) and
[docs/api-specification.md](docs/api-specification.md).

## QDay Aevum integration

| Item                   | Value                                                                  |
| ---------------------- | ---------------------------------------------------------------------- |
| Network                | QDay Aevum Testnet (chain ID `44005`)                                  |
| RPC                    | `https://rpc-test.qday.info`                                           |
| Explorer               | `https://explorer-test.qday.info`                                      |
| Settlement token       | tUSD8 ERC-20, 6 decimals, `0x456569838f1d43009A91ebA4263147Afd7233483` |
| Confirmations required | 12 (configurable via `QDAY_CONFIRMATIONS_REQUIRED`)                    |

The network is configured server-side and served to the SPA from `GET /api/v1/public/network`;
nothing is hardcoded in client code. The watcher is read-only: it holds no private key and signs
nothing. Customers pay from their own wallet via MetaMask; PayProof never asks for a key or seed
phrase.

## Testnet demonstration

A complete demo script (storyboard, narration, captions, safety rules) is in
[docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md). Short version: start the app and watcher,
link a merchant wallet, create an invoice, open its public link in a second browser profile with
a funded customer wallet, pay the exact amount in tUSD8, then watch the invoice become PAID in
PayProof and the transfer appear on QDay Explorer.

| Public invoice: awaiting payment                               | Sign in                           |
| -------------------------------------------------------------- | --------------------------------- |
| ![Public invoice payment page](docs/images/verify-invoice.png) | ![Sign in](docs/images/login.png) |

## Scripts

| Script                              | Purpose                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `npm run build`                     | Build shared, server, client                                               |
| `npm start`                         | Run the built API from `server/dist`                                       |
| `npm run worker:payments -w server` | Run the read-only QDay payment watcher (needs `QDAY_WATCHER_ENABLED=true`) |
| `npm run db:deploy`                 | Apply migrations (production-safe `migrate deploy`)                        |
| `npm run db:reset`                  | Destructive reset of the development database                              |
| `npm run dev:stop`                  | Stop the combined dev runner                                               |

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
│  └─ src/           modules/{auth,users,businesses,dashboard,wallets,invoices,
│                    public-invoices,public-config,payments,health,activity}
│                    payments/ also holds the separate `worker:payments` entry
│                    middleware, lib, utils, generated/ (Prisma client output; gitignored)
├─ client/           @payproof/client — Vite SPA
├─ scripts/          db.mjs, create-databases.mjs, dev.mjs, dev-stop.mjs, dev-lib.mjs
├─ docs/             architecture, API specification, Phase Two design, demo walkthrough
└─ .local/           PostgreSQL binaries, data, mail outbox (gitignored)
```

`shared` is compiled to `shared/dist` and consumed as a workspace package; `npm run dev` builds
it once, and `npm run test`/`npm run verify` build it before running.

## Known limitations

- **Testnet only.** Everything targets QDay Aevum testnet (chain 44005) and tUSD8; there is no mainnet configuration.
- **The watcher is a separate process.** If it is not running, invoices stay PENDING even after a customer pays. The API never starts it.
- **Exact-amount matching.** A transfer matches only when recipient, chain, token contract, and base-unit amount all match exactly one open invoice. Overpayments, underpayments, wrong-recipient transfers, and ambiguous matches become `UnmatchedTransfer` evidence for operator review; nothing is auto-refunded or auto-assigned.
- **Injected wallets only.** The customer page uses `window.ethereum` (e.g. MetaMask); WalletConnect is not implemented.
- **One chain per deployment.** `QDAY_CHAIN_ID`, RPC, and token are deployment configuration.
- **Partial unique index is hand-managed.** PostgreSQL enforces one simultaneously payable invoice per recipient/chain/token/amount through `Invoice_pending_payment_key`, which Prisma cannot express; future `migrate dev` diffs that propose dropping it must be corrected by hand.
- No email delivery for invoices; the public link is shared by the merchant.

## Security posture (summary)

Argon2id (19 MiB, t=2, p=1) · opaque 32-byte session tokens, SHA-256 at rest, 7-day absolute /
24-hour idle, rotated on login and password change, max 10 per account · server-side sessions ·
HttpOnly + SameSite=Lax + Secure (prod) cookies · signed double-submit CSRF + strict Origin on
every mutation · per-IP and per-account rate limiting · enumeration-safe registration, login,
and reset · per-object authorization returning **404** to non-members and **403** to insufficient
roles · Zod at every trust boundary · explicit response mappers (no `passwordHash`/`tokenHash`
leaves the API) · structured logs with secret redaction · security headers via Helmet.

Payment-specific controls: SIWE proof of wallet ownership (address alone is never trusted) ·
public invoice responses are allow-listed (no customer data, internal IDs, or wallet IDs) ·
PAID is only reachable from confirmed chain evidence, never from a client-supplied hash ·
ambiguous transfers are never assigned · the watcher holds no key and only performs reads.

See `SECURITY.md`, `docs/architecture.md`, and `docs/api-specification.md`.
