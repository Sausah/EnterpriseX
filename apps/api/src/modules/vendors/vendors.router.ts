import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';
import { writeAuditLog } from '../../lib/audit';

export const vendorsRouter = Router();
vendorsRouter.use(requireAuth);

vendorsRouter.get(
  '/',
  requirePermission(PERMISSIONS.VENDOR_READ),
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
      prisma.vendor.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      prisma.vendor.count({ where }),
    ]);
    res.json({
      data: items,
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  })
);

const vendorSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().max(40).optional(),
  address: z.string().max(300).optional(),
  taxId: z.string().max(60).optional(),
  paymentTerms: z.coerce.number().int().min(0).max(180).default(30),
});

vendorsRouter.post(
  '/',
  requirePermission(PERMISSIONS.VENDOR_WRITE),
  validateBody(vendorSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const created = await prisma.$transaction(async (tx) => {
      const vendor = await tx.vendor.create({
        data: {
          ...req.body,
          email: req.body.email || null,
          organizationId: orgId,
        },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'VENDOR_CREATED',
        resourceType: 'Vendor',
        resourceId: vendor.id,
        requestId: req.requestId,
        afterData: vendor,
      });
      return vendor;
    });
    res.status(201).json({ data: created });
  })
);
