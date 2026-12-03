import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "./ProtectedRoute";

const auth = vi.hoisted(() => ({
  status: "anonymous" as "loading" | "anonymous" | "authenticated",
  user: null,
  setUser: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/features/auth/AuthProvider", () => ({ useAuth: () => auth }));

function renderRoute() {
  return render(
    <MemoryRouter initialEntries={["/app"]}>
      <Routes>
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <div>Protected content</div>
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<div>Login screen</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ProtectedRoute", () => {
  it("shows a loading state while the session is resolved", () => {
    auth.status = "loading";
    renderRoute();

    expect(screen.getByText("Checking your session")).toBeInTheDocument();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("redirects anonymous visitors to the login screen", () => {
    auth.status = "anonymous";
    renderRoute();

    expect(screen.getByText("Login screen")).toBeInTheDocument();
    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
  });

  it("renders the protected content for authenticated users", () => {
    auth.status = "authenticated";
    renderRoute();

    expect(screen.getByText("Protected content")).toBeInTheDocument();
  });
});
