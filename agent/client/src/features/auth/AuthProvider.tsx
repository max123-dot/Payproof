import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserDto } from "@payproof/shared";
import { ApiError, apiRequest, ensureCsrfToken } from "@/lib/api";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

interface AuthContextValue {
  user: UserDto | null;
  status: AuthStatus;
  setUser: (user: UserDto | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Session state comes from the server (`GET /auth/me`), never from
 * localStorage. The cookie is HttpOnly, so the SPA cannot read it — it only
 * learns whether the session is valid by asking the API.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    void ensureCsrfToken().catch((error: unknown) => {
      // Mutating forms retry token acquisition and surface the failure there;
      // this prefetch is best-effort so the first submit is fast.
      console.error("PayProof: could not prefetch CSRF token", error);
    });
  }, []);

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async (): Promise<UserDto | null> => {
      try {
        const { data } = await apiRequest<{ user: UserDto }>("/auth/me");
        return data.user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
  });

  const setUser = useCallback(
    (user: UserDto | null) => {
      queryClient.setQueryData(["auth", "me"], user);
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (error) {
      // An already-expired session is a successful sign-out from the user's
      // point of view; any other failure must surface.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    queryClient.clear();
    queryClient.setQueryData(["auth", "me"], null);
  }, [queryClient]);

  const status: AuthStatus = meQuery.isPending
    ? "loading"
    : meQuery.data
      ? "authenticated"
      : "anonymous";

  const value = useMemo(
    () => ({ user: meQuery.data ?? null, status, setUser, logout }),
    [meQuery.data, status, setUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
