import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler } from '../../lib/asyncHandler';

export const orgRouter = Router();
orgRouter.use(requireAuth);

orgRouter.get(
  '/',
  requirePermission(PERMISSIONS.ORG_READ),
  asyncHandler(async (req, res) => {
    const org = await prisma.organization.findUnique({
      where: { id: req.user!.orgId },
      include: {
        branches: { orderBy: { code: 'asc' } },
        departments: { orderBy: { code: 'asc' } },
        warehouses: { orderBy: { code: 'asc' } },
      },
    });
    res.json({ data: org });
  })
);

const branchSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  location: z.string().trim().max(200).optional(),
});

orgRouter.post(
  '/branches',
  requirePermission(PERMISSIONS.ORG_WRITE),
  validateBody(branchSchema),
  asyncHandler(async (req, res) => {
    const branch = await prisma.branch.create({
      data: { ...req.body, organizationId: req.user!.orgId },
    });
    res.status(201).json({ data: branch });
  })
);

const deptSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  branchId: z.string().uuid().optional(),
});

orgRouter.post(
  '/departments',
  requirePermission(PERMISSIONS.ORG_WRITE),
  validateBody(deptSchema),
  asyncHandler(async (req, res) => {
    const dept = await prisma.department.create({
      data: { ...req.body, organizationId: req.user!.orgId },
    });
    res.status(201).json({ data: dept });
  })
);

const warehouseSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(250).optional(),
  branchId: z.string().uuid().optional(),
});

orgRouter.get(
  '/warehouses',
  requirePermission(PERMISSIONS.ORG_READ),
  asyncHandler(async (req, res) => {
    const warehouses = await prisma.warehouse.findMany({
      where: { organizationId: req.user!.orgId, isActive: true },
      orderBy: { code: 'asc' },
    });
    res.json({ data: warehouses });
  })
);

orgRouter.post(
  '/warehouses',
  requirePermission(PERMISSIONS.ORG_WRITE),
  validateBody(warehouseSchema),
  asyncHandler(async (req, res) => {
    const wh = await prisma.warehouse.create({
      data: { ...req.body, organizationId: req.user!.orgId },
    });
    res.status(201).json({ data: wh });
  })
);
