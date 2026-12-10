import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { Logo } from "@/components/ui/Logo";
import {
  BuildingIcon,
  CloseIcon,
  DashboardIcon,
  InvoiceIcon,
  LogOutIcon,
  MenuIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/ui/icons";
import { useAuth } from "@/features/auth/AuthProvider";
import { useBusinessSelection } from "@/features/businesses/business-context";

interface NavItem {
  to: string;
  label: string;
  icon: typeof DashboardIcon;
  end?: boolean;
}

const navigation: NavItem[] = [
  { to: "/app", label: "Dashboard", icon: DashboardIcon, end: true },
  { to: "/app/business", label: "Business profile", icon: BuildingIcon },
  { to: "/app/business/team", label: "Team", icon: UsersIcon },
  { to: "/app/wallets", label: "Wallets", icon: WalletIcon },
  { to: "/app/invoices", label: "Invoices", icon: InvoiceIcon },
  { to: "/app/account", label: "Account", icon: UserIcon },
  { to: "/app/security", label: "Security", icon: ShieldIcon },
];

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <ul className="space-y-1">
      {navigation.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-accent-soft text-accent"
                    : "text-ink-soft hover:bg-surface-sunken hover:text-ink",
                )
              }
            >
              <Icon className="size-[18px]" />
              {item.label}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

function BusinessSwitcher() {
  const { businesses, selectedBusinessId, setSelectedBusinessId, isPending } =
    useBusinessSelection();

  if (isPending) {
    return (
      <div className="mb-3 px-1">
        <p className="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">Business</p>
        <p className="mt-1 text-sm text-muted">Loading…</p>
      </div>
    );
  }

  if (businesses.length === 0) {
    return (
      <div className="mb-3 px-1">
        <p className="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">Business</p>
        <NavLink
          to="/app/business"
          className="mt-1 block text-sm font-medium text-accent hover:underline"
        >
          Create a business
        </NavLink>
      </div>
    );
  }

  return (
    <div className="mb-3 px-1">
      <label
        htmlFor="active-business"
        className="text-[11px] font-medium tracking-[0.1em] text-muted uppercase"
      >
        Business
      </label>
      <select
        id="active-business"
        value={selectedBusinessId ?? ""}
        onChange={(event) => setSelectedBusinessId(event.target.value)}
        className="mt-1 h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
      >
        {businesses.map((business) => (
          <option key={business.id} value={business.id}>
            {business.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function UserCard({ onSignOut }: { onSignOut: () => void }) {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="rounded-md border border-line bg-surface-sunken p-3">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 flex-none items-center justify-center rounded-full bg-ink text-xs font-semibold text-white"
        >
          {initials(user.fullName)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{user.fullName}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onSignOut}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface px-2 py-1.5 text-xs font-medium text-ink-soft hover:bg-canvas hover:text-ink"
      >
        <LogOutIcon className="size-3.5" />
        Sign out
      </button>
    </div>
  );
}

export function AppLayout() {
  const { logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  // The drawer is scoped to the route it was opened on, so navigating closes it
  // without a setState-in-effect cascade.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === location.pathname;
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const menuButton = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerPath(null);
    }
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      menuButton?.focus();
    };
  }, [drawerOpen]);

  async function handleSignOut() {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      notify("Could not sign out. Check your connection and try again.", "danger");
    }
  }

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center border-b border-line px-5">
          <Logo to="/app" />
        </div>
        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
          <BusinessSwitcher />
          <NavItems />
        </nav>
        <div className="border-t border-line p-3">
          <UserCard onSignOut={handleSignOut} />
          <p className="mt-2 px-1 text-[11px] text-muted">Phase Two · QDay testnet</p>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-surface px-4 lg:hidden">
        <Logo to="/app" />
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setDrawerPath(location.pathname)}
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
          aria-controls="mobile-navigation"
          className="inline-flex size-10 items-center justify-center rounded-md border border-line-strong text-ink hover:bg-surface-sunken"
        >
          <MenuIcon className="size-5" />
        </button>
      </header>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            tabIndex={-1}
            onClick={() => setDrawerPath(null)}
            className="absolute inset-0 bg-ink/45"
          />
          <div
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-lift"
          >
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <Logo to="/app" />
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setDrawerPath(null)}
                aria-label="Close navigation"
                className="inline-flex size-10 items-center justify-center rounded-md text-ink hover:bg-surface-sunken"
              >
                <CloseIcon className="size-5" />
              </button>
            </div>
            <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
              <BusinessSwitcher />
              <NavItems onNavigate={() => setDrawerPath(null)} />
            </nav>
            <div className="border-t border-line p-3">
              <UserCard onSignOut={handleSignOut} />
            </div>
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
