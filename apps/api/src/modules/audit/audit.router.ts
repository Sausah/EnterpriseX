import { Router } from 'express';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';

export const auditRouter = Router();
auditRouter.use(requireAuth);

auditRouter.get(
  '/',
  requirePermission(PERMISSIONS.AUDIT_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const resourceType = typeof req.query.resourceType === 'string' ? req.query.resourceType : undefined;
    const action = typeof req.query.action === 'string' ? req.query.action : undefined;
    const where = {
      organizationId: req.user!.orgId,
      ...(resourceType ? { resourceType } : {}),
      ...(action ? { action: { contains: action, mode: 'insensitive' as const } } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
      prisma.auditLog.count({ where }),
    ]);
    res.json({
      data: items,
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  })
);
