import type { AuthenticatedUser } from "./auth.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by the correlation middleware; always present in handlers. */
      correlationId: string;
      /** Set by the authentication middleware on protected routes. */
      auth?: { user: AuthenticatedUser; session: { id: string } };
      /** Parsed and validated input; populated by validateRequest(). */
      validated: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}

export {};
