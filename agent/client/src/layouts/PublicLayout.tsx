import { Link, Outlet } from "react-router";
import { Logo } from "@/components/ui/Logo";

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 sm:px-6">
          <Logo />
          <nav aria-label="Account" className="flex items-center gap-1 sm:gap-3">
            <Link
              to="/login"
              className="rounded-md px-3 py-2 text-sm font-medium text-ink-soft hover:bg-surface-sunken hover:text-ink"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="rounded-md bg-ink px-3.5 py-2 text-sm font-medium text-white hover:bg-ink-soft"
            >
              Create account
            </Link>
          </nav>
        </div>
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="text-sm font-semibold text-ink">PayProof</p>
            <p className="mt-1 text-xs text-muted">
              Smart invoice verification for the QDay ecosystem. Phase One foundation.
            </p>
          </div>
          <nav aria-label="Legal" className="flex items-center gap-5 text-sm text-ink-soft">
            <Link to="/privacy" className="hover:text-ink hover:underline">
              Privacy
            </Link>
            <Link to="/terms" className="hover:text-ink hover:underline">
              Terms
            </Link>
            <span className="text-xs text-muted">© 2026 PayProof</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
