import type { ReactNode } from "react";
import { Link } from "react-router";
import { CheckIcon } from "@/components/ui/icons";

interface AuthShellProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Split auth layout. The right-hand panel uses the proof-rail motif and labels
 * Phase Two capabilities as such — no fake screenshots or fabricated numbers.
 */
export function AuthShell({ eyebrow, title, description, children, footer }: AuthShellProps) {
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-[1.05fr_1fr]">
      <div className="mx-auto flex w-full max-w-md flex-col justify-center px-5 py-12 sm:px-8">
        <Link
          to="/"
          className="mb-8 inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted hover:text-ink"
        >
          <span aria-hidden="true">←</span> Back to PayProof
        </Link>
        <p className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">{eyebrow}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-ink-soft">{description}</p>
        <div className="mt-8">{children}</div>
        {footer ? <div className="mt-6 text-sm text-muted">{footer}</div> : null}
      </div>

      <aside className="hidden flex-col justify-between bg-ink p-12 text-white lg:flex">
        <p className="text-sm font-medium text-white/60">The PayProof proof rail</p>
        <div className="proof-rail max-w-sm space-y-7">
          <div className="flex gap-3.5">
            <span className="proof-node proof-node-solid mt-0.5">
              <CheckIcon className="size-3.5" />
            </span>
            <div>
              <p className="text-sm font-semibold">Business identity</p>
              <p className="mt-1 text-sm text-white/60">
                Accounts, roles, and tenant isolation — implemented in Phase One.
              </p>
            </div>
          </div>
          <div className="flex gap-3.5">
            <span className="proof-node mt-0.5 border-white/25 bg-white/10 text-white/70">
              <span className="size-1.5 rounded-full bg-current" />
            </span>
            <div>
              <p className="text-sm font-semibold text-white/85">Wallet registration</p>
              <p className="mt-1 text-sm text-white/50">Authorized wallet addresses — Phase Two.</p>
            </div>
          </div>
          <div className="flex gap-3.5">
            <span className="proof-node mt-0.5 border-white/25 bg-white/10 text-white/70">
              <span className="size-1.5 rounded-full bg-current" />
            </span>
            <div>
              <p className="text-sm font-semibold text-white/85">
                Signed invoices &amp; public verification
              </p>
              <p className="mt-1 text-sm text-white/50">
                QDay settlement and the verification API — later phases.
              </p>
            </div>
          </div>
        </div>
        <p className="max-w-sm text-xs leading-relaxed text-white/45">
          Sessions are server-side and cookies are HttpOnly. Passwords are hashed with Argon2id.
          Every business request is authorized against your membership in the database.
        </p>
      </aside>
    </div>
  );
}
