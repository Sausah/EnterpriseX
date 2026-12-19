import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler } from '../../lib/asyncHandler';
import { writeAuditLog } from '../../lib/audit';
import { AppError } from '../../middleware/errorHandler';

export const approvalsRouter = Router();
approvalsRouter.use(requireAuth);

approvalsRouter.get(
  '/',
  requirePermission(PERMISSIONS.APPROVAL_READ),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const items = await prisma.approvalRequest.findMany({
      where: {
        organizationId: req.user!.orgId,
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: { actions: { orderBy: { createdAt: 'asc' } } },
      take: 100,
    });
    res.json({ data: items });
  })
);

approvalsRouter.post(
  '/:id/decide',
  requirePermission(PERMISSIONS.APPROVAL_DECIDE),
  validateBody(
    z.object({
      decision: z.enum(['APPROVED', 'REJECTED']),
      comment: z.string().max(400).optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const id = String(req.params.id);
    const updated = await prisma.$transaction(async (tx) => {
      const approval = await tx.approvalRequest.findFirst({
        where: { id, organizationId: orgId },
      });
      if (!approval) throw new AppError(404, 'APPROVAL_NOT_FOUND', 'Approval request not found');
      if (approval.status !== 'PENDING') {
        throw new AppError(409, 'ALREADY_DECIDED', `Approval is already ${approval.status}`);
      }

      const decision = req.body.decision as 'APPROVED' | 'REJECTED';
      const result = await tx.approvalRequest.update({
        where: { id: approval.id },
        data: {
          status: decision,
          decidedById: req.user!.sub,
          decisionNote: req.body.comment,
          decidedAt: new Date(),
          actions: {
            create: [{ actorUserId: req.user!.sub, action: decision, comment: req.body.comment }],
          },
        },
        include: { actions: true },
      });

      // Propagate status to linked ERP entity
      if (approval.entityType === 'PURCHASE_REQUEST') {
        await tx.purchaseRequest.updateMany({
          where: { id: approval.entityId, organizationId: orgId },
          data: { status: decision },
        });
      } else if (approval.entityType === 'PURCHASE_ORDER') {
        await tx.purchaseOrder.updateMany({
          where: { id: approval.entityId, organizationId: orgId },
          data: { status: decision === 'APPROVED' ? 'APPROVED' : 'CANCELLED' },
        });
      }

      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: `APPROVAL_${decision}`,
        resourceType: approval.entityType,
        resourceId: approval.entityId,
        requestId: req.requestId,
        afterData: { approvalId: approval.id, decision, comment: req.body.comment },
      });
      return result;
    });
    res.json({ data: updated });
  })
);
