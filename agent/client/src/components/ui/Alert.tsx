import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  info: "border-accent/20 bg-accent-soft text-ink",
  success: "border-success/20 bg-success-soft text-ink",
  warning: "border-warning/25 bg-warning-soft text-ink",
  danger: "border-danger/25 bg-danger-soft text-ink",
};

interface AlertProps {
  tone?: Tone;
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  correlationId?: string;
}

export function Alert({ tone = "info", title, children, className, correlationId }: AlertProps) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("rounded-md border px-4 py-3 text-sm", tones[tone], className)}
    >
      {title ? <p className="font-semibold">{title}</p> : null}
      <div className={cn(title ? "mt-1" : undefined, "text-ink-soft")}>{children}</div>
      {correlationId ? (
        <p className="mt-2 font-mono text-[11px] text-muted">Reference: {correlationId}</p>
      ) : null}
    </div>
  );
}
