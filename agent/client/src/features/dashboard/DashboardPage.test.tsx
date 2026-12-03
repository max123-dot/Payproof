import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardDto } from "@payproof/shared";
import { ToastProvider } from "@/components/ui/Toast";
import DashboardPage from "./DashboardPage";

const dashboardState = vi.hoisted(() => ({
  current: {} as {
    isPending: boolean;
    isError: boolean;
    data?: DashboardDto;
    error?: unknown;
  },
}));

vi.mock("./queries", () => ({ useDashboard: () => dashboardState.current }));

vi.mock("@/features/auth/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "ada@example.com", fullName: "Ada Okafor" },
    status: "authenticated",
    setUser: vi.fn(),
    logout: vi.fn(),
  }),
}));

const ISO = "2026-01-01T00:00:00.000Z";

const DASHBOARD: DashboardDto = {
  user: {
    id: "user-1",
    email: "ada@example.com",
    fullName: "Ada Okafor",
    createdAt: ISO,
    updatedAt: ISO,
  },
  business: {
    id: "business-1",
    name: "Northwind Studio",
    slug: "northwind-studio",
    description: "A design studio",
    website: null,
    contactEmail: null,
    verificationStatus: "PENDING",
    createdAt: ISO,
    updatedAt: ISO,
    role: "OWNER",
  },
  stats: { wallets: 0, invoices: 0, members: 3 },
  profileCompletion: { completed: 2, total: 4, percent: 50, missing: ["website", "contactEmail"] },
  recentActivity: [
    {
      id: "activity-1",
      type: "USER_LOGGED_IN",
      summary: "Signed in",
      businessId: null,
      createdAt: ISO,
    },
  ],
  securityNotices: [],
};

function renderPage() {
  // The empty-state action renders the real create-business form, which uses
  // TanStack Query mutations, so the test tree needs a provider.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DashboardPage", () => {
  it("shows a skeleton while loading", () => {
    dashboardState.current = { isPending: true, isError: false };
    renderPage();

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.queryByText("Northwind Studio")).not.toBeInTheDocument();
  });

  it("shows a readable error when the request fails", () => {
    dashboardState.current = {
      isPending: false,
      isError: true,
      error: new Error("Database unavailable"),
    };
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load your dashboard");
    expect(screen.getByRole("alert")).toHaveTextContent("Database unavailable");
  });

  it("renders live data from the API", () => {
    dashboardState.current = { isPending: false, isError: false, data: DASHBOARD };
    renderPage();

    expect(screen.getByRole("heading", { name: "Welcome back, Ada" })).toBeInTheDocument();
    expect(screen.getByText("Northwind Studio")).toBeInTheDocument();
    expect(screen.getByText("Pending review")).toBeInTheDocument();
    expect(screen.getByText("A design studio")).toBeInTheDocument();

    const progress = screen.getByRole("progressbar", { name: "Business profile completion" });
    expect(progress).toHaveAttribute("aria-valuenow", "50");

    expect(screen.getByText("Team members").nextSibling).toHaveTextContent("3");
    expect(screen.getByText("Signed in")).toBeInTheDocument();
    expect(screen.getByText("Wallets").nextSibling).toHaveTextContent("0");
    expect(screen.getByText("Invoices").nextSibling).toHaveTextContent("0");
  });

  it("offers business creation when the user has no business yet", () => {
    dashboardState.current = {
      isPending: false,
      isError: false,
      data: { ...DASHBOARD, business: null, stats: { wallets: 0, invoices: 0, members: 0 } },
    };
    renderPage();

    expect(screen.getByText("No business profile yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create business profile" })).toBeInTheDocument();
  });
});
