import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';
import { hashPassword } from '../../lib/password';
import { writeAuditLog } from '../../lib/audit';
import { AppError } from '../../middleware/errorHandler';

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get(
  '/',
  requirePermission(PERMISSIONS.USER_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const where = { organizationId: req.user!.orgId };
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          name: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          branch: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
          userRoles: { include: { role: { select: { id: true, code: true, name: true } } } },
        },
      }),
      prisma.user.count({ where }),
    ]);
    res.json({
      data: items.map((u) => ({ ...u, roles: u.userRoles.map((ur) => ur.role) })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  })
);

usersRouter.get(
  '/roles',
  requirePermission(PERMISSIONS.USER_READ),
  asyncHandler(async (req, res) => {
    const roles = await prisma.role.findMany({
      where: { organizationId: req.user!.orgId },
      include: { rolePermissions: { include: { permission: true } } },
      orderBy: { code: 'asc' },
    });
    res.json({
      data: roles.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        isSystem: r.isSystem,
        permissions: r.rolePermissions.map((rp) => rp.permission.code),
      })),
    });
  })
);

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(8),
  roleCodes: z.array(z.string()).min(1),
  branchId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

usersRouter.post(
  '/',
  requirePermission(PERMISSIONS.USER_WRITE),
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const roles = await prisma.role.findMany({
      where: { organizationId: orgId, code: { in: req.body.roleCodes } },
    });
    if (roles.length === 0) {
      throw new AppError(400, 'INVALID_ROLES', 'No matching roles found');
    }
    const passwordHash = await hashPassword(req.body.password);
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          organizationId: orgId,
          email: req.body.email,
          name: req.body.name,
          passwordHash,
          branchId: req.body.branchId,
          departmentId: req.body.departmentId,
          userRoles: { create: roles.map((r) => ({ roleId: r.id })) },
        },
        select: { id: true, email: true, name: true, isActive: true, createdAt: true },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'USER_CREATED',
        resourceType: 'User',
        resourceId: user.id,
        requestId: req.requestId,
        afterData: { email: user.email, roles: roles.map((r) => r.code) },
      });
      return user;
    });
    res.status(201).json({ data: created });
  })
);

usersRouter.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.USER_WRITE),
  validateBody(z.object({ isActive: z.boolean() })),
  asyncHandler(async (req, res) => {
    const target = await prisma.user.findFirst({
      where: { id: String(req.params.id), organizationId: req.user!.orgId },
    });
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    const updated = await prisma.user.update({
      where: { id: target.id },
      data: { isActive: req.body.isActive },
      select: { id: true, email: true, name: true, isActive: true },
    });
    res.json({ data: updated });
  })
);
