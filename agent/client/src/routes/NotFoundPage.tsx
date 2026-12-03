import { Link } from "react-router";
import { Logo } from "@/components/ui/Logo";
import { ArrowRightIcon } from "@/components/ui/icons";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-canvas">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center px-5 sm:px-6">
          <Logo />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-16">
        <div className="w-full max-w-md text-center">
          <p className="font-mono text-sm text-muted">404</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">
            This page is not on the rail.
          </h1>
          <p className="mt-3 text-sm text-ink-soft">
            The address may be mistyped, or the page may belong to a phase that has not shipped yet.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              to="/"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-medium text-white hover:bg-ink-soft"
            >
              Back to home
              <ArrowRightIcon className="size-4" />
            </Link>
            <Link
              to="/app"
              className="inline-flex h-11 items-center rounded-md border border-line-strong bg-surface px-5 text-sm font-medium text-ink hover:bg-surface-sunken"
            >
              Go to dashboard
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
