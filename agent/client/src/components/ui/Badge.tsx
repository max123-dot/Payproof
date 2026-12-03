import type { ReactNode } from "react";
import {
  ROLE_LABELS,
  VERIFICATION_LABELS,
  type Role,
  type VerificationStatus,
} from "@payproof/shared";
import { cn } from "@/lib/cn";

const verificationStyles: Record<VerificationStatus, string> = {
  NOT_STARTED: "border-line-strong bg-surface-sunken text-muted",
  PENDING: "border-warning/25 bg-warning-soft text-warning",
  VERIFIED: "border-success/25 bg-success-soft text-success",
  REJECTED: "border-danger/25 bg-danger-soft text-danger",
  REQUIRES_REVIEW: "border-accent/25 bg-accent-soft text-accent",
};

const roleStyles: Record<Role, string> = {
  OWNER: "border-accent/25 bg-accent-soft text-accent",
  ADMIN: "border-line-strong bg-surface-sunken text-ink-soft",
  MEMBER: "border-line bg-canvas text-muted",
};

function Pill({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <Pill className={verificationStyles[status]}>{VERIFICATION_LABELS[status]}</Pill>;
}

export function RoleBadge({ role }: { role: Role }) {
  return <Pill className={roleStyles[role]}>{ROLE_LABELS[role]}</Pill>;
}

export function NeutralBadge({ children }: { children: ReactNode }) {
  return <Pill className="border-line-strong bg-surface-sunken text-muted">{children}</Pill>;
}
