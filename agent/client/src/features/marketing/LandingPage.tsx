import { Link } from "react-router";
import {
  ArrowRightIcon,
  CheckIcon,
  ShieldIcon,
  UsersIcon,
  BuildingIcon,
} from "@/components/ui/icons";

const phaseOne = [
  {
    icon: ShieldIcon,
    title: "Accounts you can reason about",
    body: "Server-side sessions, Argon2id password hashing, rate limiting, and enumeration-safe recovery flows. Security decisions are enforced in the API, not in the browser.",
  },
  {
    icon: BuildingIcon,
    title: "A real business identity",
    body: "Create and maintain your business profile with ownership isolation. Every request is authorised against your membership record in PostgreSQL.",
  },
  {
    icon: UsersIcon,
    title: "Roles that mean something",
    body: "Owners and administrators can edit the profile; members can read it. Roles are resolved from the database on each request — never trusted from the client.",
  },
];

const laterPhases = [
  { label: "Wallet registration", detail: "Authorised payout addresses" },
  { label: "Signed invoices", detail: "Tamper-evident invoice records" },
  { label: "Public verification", detail: "Third-party proof checks" },
  { label: "QDay settlement", detail: "On-chain payment confirmation" },
];

export default function LandingPage() {
  return (
    <>
      <section className="mx-auto w-full max-w-6xl px-5 pt-14 pb-16 sm:px-6 sm:pt-20 lg:pt-24">
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="fade-up">
            <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface px-3 py-1 text-xs font-medium text-ink-soft">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              Phase One · Foundation
            </p>
            <h1 className="mt-5 text-4xl leading-[1.08] font-semibold tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Invoices that carry
              <br />
              their own proof.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
              PayProof is verification infrastructure for business invoices. Phase One establishes
              the part everything else depends on: trustworthy accounts, business identities, and
              access control.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/register"
                className="inline-flex h-12 items-center gap-2 rounded-md bg-ink px-6 text-sm font-medium text-white transition-colors hover:bg-ink-soft"
              >
                Create your account
                <ArrowRightIcon className="size-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex h-12 items-center rounded-md border border-line-strong bg-surface px-6 text-sm font-medium text-ink transition-colors hover:bg-surface-sunken"
              >
                Sign in
              </Link>
            </div>
            <p className="mt-4 text-xs text-muted">
              No wallet, card, or blockchain details are collected in Phase One.
            </p>
          </div>

          <div className="fade-up fade-up-delay-1">
            <div className="rounded-lg border border-line bg-surface p-6 shadow-card sm:p-8">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                  Proof rail
                </p>
                <span className="font-mono text-[11px] text-muted">v0.1</span>
              </div>

              <ol className="proof-rail mt-6 space-y-6">
                <RailItem
                  done
                  title="Business identity"
                  body="Account, business profile, and role-based access — live now."
                  tag="Phase One"
                />
                <RailItem
                  title="Wallet registration"
                  body="Register the addresses authorised to receive settlement."
                  tag="Phase Two"
                />
                <RailItem
                  title="Signed invoice"
                  body="Issue an invoice whose contents can be verified later."
                  tag="Phase Two"
                />
                <RailItem
                  title="Public verification"
                  body="Let a third party confirm an invoice without an account."
                  tag="Phase Three"
                />
              </ol>

              <div className="mt-7 rounded-md border border-line bg-surface-sunken px-4 py-3">
                <p className="text-xs leading-relaxed text-muted">
                  Only the first step is implemented. The remaining stages are labelled honestly
                  because they are not part of this release.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">
              What Phase One delivers
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              The foundation, built to production standards.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">
              Everything below is implemented end to end — API, database, tests, and interface.
              Nothing on this page is a mock.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {phaseOne.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="rounded-lg border border-line bg-canvas p-6 transition-shadow hover:shadow-card"
                >
                  <span className="flex size-10 items-center justify-center rounded-md border border-line-strong bg-surface text-accent">
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-ink">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{item.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-6 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">
              Deliberately scoped
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              No half-built promises.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">
              A verification product is only as trustworthy as its weakest component. Phase One
              ships fewer features, each finished and tested, instead of a broad surface with
              placeholders behind it.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-ink-soft">
              {[
                "No blockchain, wallet, or smart contract code",
                "No card data and no payment processing",
                "No mocked authentication or in-memory persistence",
                "No public verification endpoint yet",
              ].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <CheckIcon className="mt-0.5 size-4 flex-none text-success" />
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-line bg-surface p-6 shadow-card sm:p-8">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              Later phases
            </p>
            <ul className="mt-5 divide-y divide-line">
              {laterPhases.map((phase) => (
                <li key={phase.label} className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <p className="text-sm font-medium text-ink">{phase.label}</p>
                    <p className="mt-0.5 text-xs text-muted">{phase.detail}</p>
                  </div>
                  <span className="flex-none rounded-full border border-line-strong bg-surface-sunken px-2.5 py-0.5 text-xs text-muted">
                    Planned
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-xs leading-relaxed text-muted">
              These items are not available in this build. They are listed so the product boundary
              is explicit.
            </p>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-ink">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-5 py-14 sm:px-6 sm:py-16 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Start with an account you control.
            </h2>
            <p className="mt-2 max-w-xl text-sm text-white/60">
              Create a business profile, invite your team later, and be ready for invoicing when it
              ships.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/register"
              className="inline-flex h-12 items-center gap-2 rounded-md bg-white px-6 text-sm font-medium text-ink transition-colors hover:bg-white/90"
            >
              Create account
              <ArrowRightIcon className="size-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex h-12 items-center rounded-md border border-white/25 px-6 text-sm font-medium text-white transition-colors hover:bg-white/10"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function RailItem({
  title,
  body,
  tag,
  done = false,
}: {
  title: string;
  body: string;
  tag: string;
  done?: boolean;
}) {
  return (
    <li className="flex gap-3.5">
      <span className={done ? "proof-node proof-node-solid mt-0.5" : "proof-node mt-0.5"}>
        {done ? (
          <CheckIcon className="size-3.5" />
        ) : (
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        )}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <span className="rounded-full border border-line-strong bg-surface-sunken px-2 py-0.5 text-[11px] text-muted">
            {tag}
          </span>
        </div>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">{body}</p>
      </div>
    </li>
  );
}
