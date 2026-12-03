import { Link } from "react-router";
import { cn } from "@/lib/cn";

interface LogoProps {
  className?: string;
  tone?: "ink" | "light";
  to?: string;
}

/**
 * Mark: a proof seal — a rounded square with a check cut by a hairline rail.
 * Rendered inline so it costs no network request and inherits currentColor.
 */
export function Logo({ className, tone = "ink", to = "/" }: LogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg
        aria-hidden="true"
        viewBox="0 0 32 32"
        className={cn("size-8", tone === "ink" ? "text-ink" : "text-white")}
      >
        <rect x="1" y="1" width="30" height="30" rx="9" fill="currentColor" />
        <path
          d="M10 16.5 14 20.5 22.5 11.5"
          fill="none"
          stroke={tone === "ink" ? "#f7f5f0" : "#0e1b2a"}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="16" r="11.5" fill="none" stroke="currentColor" strokeOpacity="0.18" />
      </svg>
      <span
        className={cn(
          "text-lg font-semibold tracking-tight",
          tone === "ink" ? "text-ink" : "text-white",
        )}
      >
        PayProof
      </span>
    </span>
  );

  return (
    <Link to={to} aria-label="PayProof home" className="rounded-sm">
      {content}
    </Link>
  );
}
