import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicInvoiceResponse, PublicNetworkConfig } from "@payproof/shared";
import VerifyInvoicePage from "./VerifyInvoicePage";

const invoiceState = vi.hoisted(() => ({
  current: {} as {
    isPending: boolean;
    isError: boolean;
    data?: PublicInvoiceResponse;
    error?: unknown;
  },
  lastOptions: undefined as { poll?: boolean } | undefined,
}));

vi.mock("./queries", () => ({
  usePublicInvoice: (_publicId: string | undefined, options?: { poll?: boolean }) => {
    invoiceState.lastOptions = options;
    return invoiceState.current;
  },
}));

const NETWORK: PublicNetworkConfig = {
  chainId: 44005,
  chainName: "QDay Aevum Testnet",
  rpcUrl: "https://rpc-test.qday.info",
  explorerUrl: "https://explorer-test.qday.info",
  tokenAddress: "0x456569838f1d43009A91ebA4263147Afd7233483",
  tokenSymbol: "tUSD8",
  tokenDecimals: 6,
  confirmationsRequired: 12,
};

const networkState = vi.hoisted(() => ({
  current: undefined as unknown,
}));

vi.mock("@/features/network/queries", () => ({
  usePublicNetwork: () => ({
    data: networkState.current,
    isError: false,
    error: null,
  }),
}));

const RECIPIENT = "0x1111111111111111111111111111111111111111";
const ACCOUNT = "0x2222222222222222222222222222222222222222";
const TX_HASH = `0x${"ab".repeat(32)}`;

const INVOICE: PublicInvoiceResponse = {
  publicId: "public-id-1234567890",
  status: "PENDING",
  amountBaseUnits: "125000000",
  tokenSymbol: "tUSD8",
  tokenDecimals: 6,
  chainId: 44005,
  recipientAddress: RECIPIENT,
  contentHash: `sha256:${"a".repeat(64)}`,
  issuer: { businessName: "Northwind Studio" },
  createdAt: "2026-01-01T00:00:00.000Z",
  expiresAt: "2099-01-31T00:00:00.000Z",
  paidAt: null,
  txHash: null,
};

type RequestArgs = { method: string; params?: unknown[] };
type Handler = (params?: unknown[]) => unknown;

function installProvider(overrides: Record<string, Handler> = {}) {
  const request = vi.fn(async ({ method, params }: RequestArgs) => {
    const override = overrides[method];
    if (override) return override(params);
    switch (method) {
      case "eth_accounts":
        return [];
      case "eth_requestAccounts":
        return [ACCOUNT];
      case "eth_chainId":
        return "0xabe5";
      case "eth_sendTransaction":
        return TX_HASH;
      default:
        return null;
    }
  });

  window.ethereum = { request } as never;
  return request;
}

function page() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/verify/public-id-1234567890"]}>
        <Routes>
          <Route path="/verify/:publicId" element={<VerifyInvoicePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function renderPage() {
  return render(page());
}

beforeEach(() => {
  vi.clearAllMocks();
  networkState.current = NETWORK;
  invoiceState.lastOptions = undefined;
  invoiceState.current = { isPending: false, isError: false, data: INVOICE };
  delete (window as { ethereum?: unknown }).ethereum;
});

describe("VerifyInvoicePage", () => {
  it("renders only the allow-listed public fields plus the recipient", () => {
    invoiceState.current = {
      isPending: false,
      isError: false,
      data: {
        ...INVOICE,
        // A malicious or buggy server response must not leak into the page.
        customerEmail: "grace@example.com",
        customerName: "Grace Hopper",
        description: "Private project details",
        merchantWalletId: "wallet-secret",
      } as PublicInvoiceResponse,
    };

    renderPage();

    expect(screen.getByRole("heading", { name: "Northwind Studio" })).toBeInTheDocument();
    expect(screen.getByText("125 tUSD8")).toBeInTheDocument();
    expect(screen.getByText("Awaiting confirmed payment")).toBeInTheDocument();
    expect(screen.getAllByText(RECIPIENT).length).toBeGreaterThan(0);
    expect(screen.getByText(/QDay Aevum Testnet/)).toBeInTheDocument();
    expect(screen.queryByText("grace@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("Grace Hopper")).not.toBeInTheDocument();
    expect(screen.queryByText("Private project details")).not.toBeInTheDocument();
    expect(screen.queryByText("wallet-secret")).not.toBeInTheDocument();
  });

  it("connects an injected wallet", async () => {
    const request = installProvider();
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: /connect wallet/i }));

    await screen.findByText(/Connected as/);
    expect(request).toHaveBeenCalledWith({ method: "eth_requestAccounts" });
    expect(screen.getByRole("button", { name: /^pay 125 tusd8$/i })).toBeEnabled();
  });

  it("explains a wallet rejection instead of failing silently", async () => {
    installProvider({
      eth_requestAccounts: () => {
        throw Object.assign(new Error("User rejected"), { code: 4001 });
      },
    });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: /connect wallet/i }));

    expect(await screen.findByText("Payment not sent")).toBeInTheDocument();
    expect(screen.getByText("You declined the request in your wallet.")).toBeInTheDocument();
  });

  it("detects the wrong network and switches to QDay", async () => {
    let chainId = "0x1";
    const request = installProvider({
      eth_accounts: () => [ACCOUNT],
      eth_chainId: () => chainId,
      wallet_switchEthereumChain: () => {
        chainId = "0xabe5";
        return null;
      },
    });
    renderPage();

    expect(await screen.findByText("Wrong network")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /switch to qday/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^pay 125 tusd8$/i })).toBeEnabled(),
    );
    expect(request).toHaveBeenCalledWith({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0xabe5" }],
    });
  });

  it("submits the exact ERC-20 transfer parameters", async () => {
    const request = installProvider({
      eth_accounts: () => [ACCOUNT],
    });
    renderPage();

    await screen.findByText(/Connected as/);
    await userEvent.click(screen.getByRole("button", { name: /^pay 125 tusd8$/i }));

    await screen.findByText("Transaction submitted");

    const expectedData =
      "0xa9059cbb" +
      RECIPIENT.slice(2).padStart(64, "0") +
      "0000000000000000000000000000000000000000000000000000000007735940";

    expect(request).toHaveBeenCalledWith({
      method: "eth_sendTransaction",
      params: [{ from: ACCOUNT, to: NETWORK.tokenAddress, data: expectedData }],
    });
    expect(screen.getByText(TX_HASH)).toBeInTheDocument();
    // A hash from the wallet is not a payment.
    expect(screen.queryByText("Payment verified")).not.toBeInTheDocument();
    expect(screen.getByText("Awaiting confirmed payment")).toBeInTheDocument();
    expect(invoiceState.lastOptions?.poll).toBe(true);
  });

  it("prevents a second submission while the wallet is still deciding", async () => {
    let resolveSend: ((hash: string) => void) | undefined;
    const request = installProvider({
      eth_accounts: () => [ACCOUNT],
      eth_sendTransaction: () => new Promise<string>((resolve) => (resolveSend = resolve)),
    });
    renderPage();

    await screen.findByText(/Connected as/);
    const payButton = screen.getByRole("button", { name: /^pay 125 tusd8$/i });

    fireEvent.click(payButton);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /waiting for wallet approval/i })).toBeDisabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: /waiting for wallet approval/i }));

    expect(
      request.mock.calls.filter(([args]) => (args as RequestArgs).method === "eth_sendTransaction"),
    ).toHaveLength(1);

    resolveSend?.(TX_HASH);
    await screen.findByText("Transaction submitted");
  });

  it("disables payment when the amount is not a valid base-unit integer", async () => {
    invoiceState.current = {
      isPending: false,
      isError: false,
      data: { ...INVOICE, amountBaseUnits: "125.5" },
    };
    installProvider({ eth_accounts: () => [ACCOUNT] });
    renderPage();

    await screen.findByText(/Connected as/);
    expect(
      screen.getByText("The invoice amount is not a valid base-unit integer."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^pay/i })).toBeDisabled();
  });

  it("shows the verified state only after the backend reports PAID", async () => {
    installProvider({ eth_accounts: () => [ACCOUNT] });
    const first = renderPage();

    await screen.findByText(/Connected as/);
    expect(screen.getByText("Awaiting confirmed payment")).toBeInTheDocument();
    expect(screen.queryByText("Payment verified")).not.toBeInTheDocument();

    first.unmount();
    invoiceState.current = {
      isPending: false,
      isError: false,
      data: {
        ...INVOICE,
        status: "PAID",
        paidAt: "2026-01-02T00:00:00.000Z",
        txHash: TX_HASH,
      },
    };
    renderPage();

    expect(screen.getByText("Payment verified")).toBeInTheDocument();
    expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^pay /i })).not.toBeInTheDocument();
  });
});
