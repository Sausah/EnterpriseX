import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';

export const customersRouter = Router();
customersRouter.use(requireAuth);

customersRouter.get(
  '/',
  requirePermission(PERMISSIONS.CUSTOMER_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const where = {
      organizationId: req.user!.orgId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { code: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      prisma.customer.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      prisma.customer.count({ where }),
    ]);
    res.json({ data: items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  })
);

const customerSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().max(40).optional(),
  address: z.string().max(300).optional(),
  creditLimit: z.coerce.number().min(0).default(50000),
  paymentTerms: z.coerce.number().int().min(0).max(180).default(30),
});

customersRouter.post(
  '/',
  requirePermission(PERMISSIONS.CUSTOMER_WRITE),
  validateBody(customerSchema),
  asyncHandler(async (req, res) => {
    const created = await prisma.customer.create({
      data: {
        ...req.body,
        email: req.body.email || null,
        organizationId: req.user!.orgId,
      },
    });
    res.status(201).json({ data: created });
  })
);
