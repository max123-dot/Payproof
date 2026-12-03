import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import LoginPage from "./LoginPage";

const auth = vi.hoisted(() => ({
  status: "anonymous" as "loading" | "anonymous" | "authenticated",
  user: null,
  setUser: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => auth }));

const loginRequest = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ loginRequest }));

function renderLogin() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app" element={<div>Dashboard screen</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.status = "anonymous";
});

describe("LoginPage", () => {
  it("blocks submission and reports field errors for an empty form", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(loginRequest).not.toHaveBeenCalled();
  });

  it("submits valid credentials and hands the user to the auth context", async () => {
    const user = userEvent.setup();
    loginRequest.mockResolvedValue({
      data: {
        user: {
          id: "user-1",
          email: "ada@example.com",
          fullName: "Ada Okafor",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      },
    });

    renderLogin();

    await user.type(screen.getByLabelText("Email address"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(loginRequest).toHaveBeenCalledWith({
        email: "ada@example.com",
        password: "correct-horse-battery",
      });
    });
    await waitFor(() => {
      expect(auth.setUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: "ada@example.com" }),
      );
    });
  });

  it("surfaces the server message and correlation id when sign-in fails", async () => {
    const user = userEvent.setup();
    loginRequest.mockRejectedValue(
      new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect.",
        undefined,
        "corr-123",
      ),
    );

    renderLogin();

    await user.type(screen.getByLabelText("Email address"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password-value");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.getByText("Reference: corr-123")).toBeInTheDocument();
    expect(auth.setUser).not.toHaveBeenCalled();
  });
});
