import { Router } from "express";
import {
  businessIdParamSchema,
  createInvoiceSchema,
  invoiceIdParamSchema,
  invoiceListQuerySchema,
  type CreateInvoiceInput,
  type InvoiceListQuery,
} from "@payproof/shared";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { clientIp, limiters, rateLimit } from "../../lib/rate-limit.js";
import { validateRequest } from "../../middleware/validate.js";
import { cancelInvoice, createInvoice, getInvoice, listInvoices } from "./invoices.service.js";

/**
 * Business-scoped invoice routes. Authentication, CSRF, and the global API
 * rate limiter are attached globally in app.ts; membership and role checks
 * happen inside each service call.
 */
export const invoicesRouter = Router();

invoicesRouter.post(
  "/businesses/:businessId/invoices",
  authenticate,
  rateLimit(limiters.invoiceCreate, clientIp),
  validateRequest({ params: businessIdParamSchema, body: createInvoiceSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId } = req.validated.params as { businessId: string };
    const invoice = await createInvoice(
      user.id,
      businessId,
      req.validated.body as CreateInvoiceInput,
    );
    res.status(201).json({ data: invoice });
  },
);

invoicesRouter.get(
  "/businesses/:businessId/invoices",
  authenticate,
  validateRequest({ params: businessIdParamSchema, query: invoiceListQuerySchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId } = req.validated.params as { businessId: string };
    const query = req.validated.query as InvoiceListQuery;
    const { invoices, total } = await listInvoices(user.id, businessId, query);
    res.json({
      data: invoices,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  },
);

invoicesRouter.get(
  "/businesses/:businessId/invoices/:invoiceId",
  authenticate,
  validateRequest({ params: invoiceIdParamSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId, invoiceId } = req.validated.params as {
      businessId: string;
      invoiceId: string;
    };
    const invoice = await getInvoice(user.id, businessId, invoiceId);
    res.json({ data: invoice });
  },
);

invoicesRouter.post(
  "/businesses/:businessId/invoices/:invoiceId/cancel",
  authenticate,
  validateRequest({ params: invoiceIdParamSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { businessId, invoiceId } = req.validated.params as {
      businessId: string;
      invoiceId: string;
    };
    const invoice = await cancelInvoice(user.id, businessId, invoiceId);
    res.json({ data: invoice });
  },
);
