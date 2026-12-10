import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { isShuttingDown } from "./lifecycle.js";
import { apiRateLimit } from "./lib/rate-limit.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { businessesRouter } from "./modules/businesses/businesses.routes.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { invoicesRouter } from "./modules/invoices/invoices.routes.js";
import { publicConfigRouter } from "./modules/public-config/public-config.routes.js";
import { publicInvoicesRouter } from "./modules/public-invoices/public-invoices.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { walletsRouter } from "./modules/wallets/wallets.routes.js";
import { csrfProtection } from "./middleware/csrf.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { AppError } from "./lib/errors.js";
import { requestContext } from "./middleware/request-context.js";
import { requestLogger } from "./middleware/request-logger.js";

export function createApp(): express.Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);

  app.use(
    helmet({
      // The API returns JSON only; a maximally restrictive CSP still protects
      // against content sniffing into an HTML context (SECURITY.md §5).
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: env.NODE_ENV === "production" ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    );
    next();
  });

  app.use(requestContext);
  app.use(requestLogger);

  // Once shutdown starts, refuse new work so no handler can reach Prisma after
  // the pool has been disconnected.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    if (isShuttingDown()) {
      res.setHeader("Connection", "close");
      next(new AppError(503, "SERVICE_UNAVAILABLE", "Server is shutting down."));
      return;
    }
    next();
  });

  app.use(express.json({ limit: "100kb", strict: true }));
  app.use(cookieParser());

  // Health checks are unauthenticated and exempt from the general API limiter
  // so monitoring cannot exhaust a user-facing quota, but they are still
  // marked non-cacheable.
  app.use("/api/v1", (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use("/api/v1", healthRouter);

  app.use("/api/v1", apiRateLimit, csrfProtection);
  app.use(
    "/api/v1",
    authRouter,
    usersRouter,
    businessesRouter,
    dashboardRouter,
    walletsRouter,
    invoicesRouter,
    publicInvoicesRouter,
    publicConfigRouter,
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
