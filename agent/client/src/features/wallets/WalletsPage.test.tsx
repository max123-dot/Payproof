import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import WalletsPage from "./WalletsPage";

const businessState = vi.hoisted(() => ({
  selectedBusiness: {
    id: "business-1",
    name: "Northwind Studio",
    slug: "northwind-studio",
    description: null,
    website: null,
    contactEmail: null,
    verificationStatus: "PENDING",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    role: "OWNER",
  },
}));

vi.mock("@/features/businesses/business-context", () => ({
  useBusinessSelection: () => businessState,
}));

const network = {
  chainId: 44005,
  chainName: "QDay Aevum Testnet",
  rpcUrl: "https://rpc-test.qday.info",
  explorerUrl: "https://explorer-test.qday.info",
  tokenAddress: "0x456569838f1d43009A91ebA4263147Afd7233483",
  tokenSymbol: "tUSD8",
  tokenDecimals: 6,
  confirmationsRequired: 12,
};

vi.mock("@/features/network/queries", () => ({
  usePublicNetwork: () => ({ data: network, isError: false, error: null }),
}));

const walletFns = vi.hoisted(() => ({
  getInjectedProvider: vi.fn(() => ({ request: vi.fn() })),
  requestWalletAccounts: vi.fn(async () => "0x1234567890abcdef1234567890abcdef12345678"),
  ensureQdayNetwork: vi.fn(async () => undefined),
  signWalletMessage: vi.fn(async () => `0x${"ab".repeat(65)}`),
  walletErrorMessage: vi.fn((error: unknown) =>
    error instanceof Error ? error.message : "wallet error",
  ),
}));

vi.mock("@/lib/wallet", () => walletFns);

const queryFns = vi.hoisted(() => ({
  challenge: vi.fn(async () => ({
    challengeId: "22222222-2222-4222-8222-222222222222",
    message: "Sign in to PayProof",
    expiresAt: "2026-01-01T00:05:00.000Z",
  })),
  verify: vi.fn(async () => ({ id: "wallet-1" })),
  revoke: vi.fn(async () => ({ id: "wallet-1" })),
}));

vi.mock("./queries", () => ({
  useWallets: () => ({
    isPending: false,
    isError: false,
    data: {
      wallets: [
        {
          id: "wallet-1",
          addressChecksum: "0x1234567890AbcdEF1234567890aBcdef12345678",
          chainId: 44005,
          status: "ACTIVE",
          verifiedAt: "2026-01-01T00:00:00.000Z",
          revokedAt: null,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    },
  }),
  useCreateWalletChallenge: () => ({ mutateAsync: queryFns.challenge }),
  useVerifyWallet: () => ({ mutateAsync: queryFns.verify }),
  useRevokeWallet: () => ({ mutateAsync: queryFns.revoke, isPending: false, variables: undefined }),
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <WalletsPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("WalletsPage", () => {
  it("lists linked wallets", () => {
    renderPage();
    expect(screen.getByText("0x1234567890AbcdEF1234567890aBcdef12345678")).toBeInTheDocument();
  });

  it("does not send a verify request when the signature is rejected", async () => {
    walletFns.signWalletMessage.mockRejectedValueOnce(new Error("You declined the request."));
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Link wallet" }));

    expect(await screen.findByText("You declined the request.")).toBeInTheDocument();
    await waitFor(() => expect(queryFns.challenge).toHaveBeenCalledTimes(1));
    expect(queryFns.verify).not.toHaveBeenCalled();
  });

  it("blocks linking when the wallet is on the wrong network", async () => {
    walletFns.ensureQdayNetwork.mockRejectedValueOnce(new Error("Wrong network."));
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Link wallet" }));

    expect(await screen.findByText("Wrong network.")).toBeInTheDocument();
    expect(queryFns.challenge).not.toHaveBeenCalled();
    expect(queryFns.verify).not.toHaveBeenCalled();
  });
});
