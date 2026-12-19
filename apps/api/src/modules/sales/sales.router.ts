import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';
import { generateDocNumber } from '../../lib/numbering';
import { roundMoney } from '../../lib/decimal';
import { writeAuditLog } from '../../lib/audit';
import { createBalancedJournalInTx } from '../../lib/accounting';
import { AppError } from '../../middleware/errorHandler';

export const salesRouter = Router();
salesRouter.use(requireAuth);

salesRouter.get(
  '/orders',
  requirePermission(PERMISSIONS.SALES_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const where = { organizationId: req.user!.orgId };
    const [items, total] = await Promise.all([
      prisma.salesOrder.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, code: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
          lines: { include: { item: { select: { id: true, sku: true, name: true } } } },
        },
      }),
      prisma.salesOrder.count({ where }),
    ]);
    res.json({ data: items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  })
);

const soSchema = z.object({
  customerId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  notes: z.string().max(400).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        quantity: z.coerce.number().positive(),
        unitPrice: z.coerce.number().positive(),
      })
    )
    .min(1),
});

salesRouter.post(
  '/orders',
  requirePermission(PERMISSIONS.SALES_WRITE),
  validateBody(soSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const computedLines = req.body.lines.map((l: { itemId: string; quantity: number; unitPrice: number }) => ({
      itemId: l.itemId,
      quantity: roundMoney(l.quantity),
      unitPrice: roundMoney(l.unitPrice),
      lineTotal: roundMoney(l.quantity * l.unitPrice),
    }));
    const totalAmount = roundMoney(computedLines.reduce((s: number, l: { lineTotal: number }) => s + l.lineTotal, 0));

    const so = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({ where: { id: req.body.customerId, organizationId: orgId } });
      if (!customer) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found');

      const created = await tx.salesOrder.create({
        data: {
          organizationId: orgId,
          customerId: customer.id,
          warehouseId: req.body.warehouseId,
          soNumber: generateDocNumber('SO'),
          status: 'CONFIRMED',
          notes: req.body.notes,
          totalAmount,
          createdById: req.user!.sub,
          lines: { create: computedLines },
        },
        include: { customer: true, lines: true },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'SO_CREATED',
        resourceType: 'SalesOrder',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: { soNumber: created.soNumber, totalAmount },
      });
      return created;
    });
    res.status(201).json({ data: so });
  })
);

salesRouter.post(
  '/orders/:id/fulfill',
  requirePermission(PERMISSIONS.SALES_WRITE),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const id = String(req.params.id);
    const result = await prisma.$transaction(async (tx) => {
      const so = await tx.salesOrder.findFirst({
        where: { id, organizationId: orgId },
        include: { lines: { include: { item: true } } },
      });
      if (!so) throw new AppError(404, 'SO_NOT_FOUND', 'Sales order not found');
      if (so.status !== 'CONFIRMED') {
        throw new AppError(409, 'INVALID_STATUS', `Cannot fulfill SO in status ${so.status}`);
      }

      let totalCogs = 0;
      for (const line of so.lines) {
        const bal = await tx.stockBalance.findUnique({
          where: { itemId_warehouseId: { itemId: line.itemId, warehouseId: so.warehouseId } },
        });
        const onHand = bal ? Number(bal.quantity) : 0;
        const qty = Number(line.quantity);
        if (onHand < qty) {
          throw new AppError(400, 'INSUFFICIENT_STOCK', `Insufficient stock for ${line.item.sku} (available: ${onHand})`);
        }
        const cost = bal ? Number(bal.avgUnitCost) || Number(line.item.standardCost) : Number(line.item.standardCost);
        const lineCogs = roundMoney(qty * cost);
        totalCogs += lineCogs;
        const nextQty = roundMoney(onHand - qty);

        await tx.stockBalance.update({
          where: { itemId_warehouseId: { itemId: line.itemId, warehouseId: so.warehouseId } },
          data: { quantity: nextQty },
        });
        await tx.stockLedger.create({
          data: {
            itemId: line.itemId,
            warehouseId: so.warehouseId,
            movementType: 'ISSUE',
            quantity: -qty,
            balanceAfter: nextQty,
            unitCost: cost,
            totalCost: lineCogs,
            sourceType: 'SALES_ORDER',
            sourceId: so.id,
            reference: so.soNumber,
            createdById: req.user!.sub,
          },
        });
      }

      totalCogs = roundMoney(totalCogs);
      if (totalCogs > 0) {
        await createBalancedJournalInTx(tx, {
          organizationId: orgId,
          description: `COGS for Sales Order ${so.soNumber}`,
          reference: so.soNumber,
          sourceModule: 'SALES',
          sourceId: so.id,
          status: 'POSTED',
          createdById: req.user!.sub,
          lines: [
            { accountCode: '5000', description: 'Cost of Goods Sold', debit: totalCogs, credit: 0 },
            { accountCode: '1200', description: 'Inventory issued', debit: 0, credit: totalCogs },
          ],
        });
      }

      const updated = await tx.salesOrder.update({
        where: { id: so.id },
        data: { status: 'FULFILLED' },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'SO_FULFILLED',
        resourceType: 'SalesOrder',
        resourceId: so.id,
        requestId: req.requestId,
        afterData: { soNumber: so.soNumber, totalCogs },
      });
      return updated;
    });
    res.json({ data: result });
  })
);
