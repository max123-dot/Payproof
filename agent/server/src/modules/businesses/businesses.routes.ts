import { Router, type Request } from "express";
import {
  createBusinessSchema,
  idParamSchema,
  paginationSchema,
  updateBusinessSchema,
  type CreateBusinessInput,
  type PaginationInput,
  type UpdateBusinessInput,
} from "@payproof/shared";
import { authenticate, requireAuth } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import {
  createBusiness,
  getBusiness,
  listBusinessMembers,
  listBusinesses,
  updateBusiness,
} from "./businesses.service.js";

export const businessesRouter = Router();

// Authentication is attached per route. A router-wide `use(authenticate)`
// would also intercept unmatched paths mounted at /api/v1 and turn a 404 into
// a misleading 401.

function meta(req: Request) {
  return { ip: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

businessesRouter.post(
  "/businesses",
  authenticate,
  validateRequest({ body: createBusinessSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const business = await createBusiness(
      user.id,
      req.validated.body as CreateBusinessInput,
      meta(req),
    );
    res.status(201).json({ data: business });
  },
);

businessesRouter.get(
  "/businesses",
  authenticate,
  validateRequest({ query: paginationSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { page, limit } = req.validated.query as PaginationInput;
    const { businesses, total } = await listBusinesses(user.id, page, limit);
    res.json({
      data: businesses,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  },
);

businessesRouter.get(
  "/businesses/:id",
  authenticate,
  validateRequest({ params: idParamSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { id } = req.validated.params as { id: string };
    const business = await getBusiness(user.id, id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: business });
  },
);

businessesRouter.patch(
  "/businesses/:id",
  authenticate,
  validateRequest({ params: idParamSchema, body: updateBusinessSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { id } = req.validated.params as { id: string };
    const business = await updateBusiness(
      user.id,
      id,
      req.validated.body as UpdateBusinessInput,
      meta(req),
    );
    res.json({ data: business });
  },
);

businessesRouter.get(
  "/businesses/:id/members",
  authenticate,
  validateRequest({ params: idParamSchema, query: paginationSchema }),
  async (req, res) => {
    const { user } = requireAuth(req);
    const { id } = req.validated.params as { id: string };
    const { page, limit } = req.validated.query as PaginationInput;
    const { members, total } = await listBusinessMembers(user.id, id, page, limit);
    res.json({
      data: members,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  },
);
