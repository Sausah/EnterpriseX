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
import { writeAuditLog, writeOutboxEvent } from '../../lib/audit';
import { createBalancedJournalInTx } from '../../lib/accounting';
import { AppError } from '../../middleware/errorHandler';
import { idempotency } from '../../middleware/idempotency';

export const procurementRouter = Router();
procurementRouter.use(requireAuth);

// --- Purchase Requests ---
procurementRouter.get(
  '/requests',
  requirePermission(PERMISSIONS.PROCUREMENT_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const where = { organizationId: req.user!.orgId };
    const [items, total] = await Promise.all([
      prisma.purchaseRequest.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          department: { select: { name: true } },
          lines: { include: { item: { select: { sku: true, name: true } } } },
        },
      }),
      prisma.purchaseRequest.count({ where }),
    ]);
    res.json({ data: items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  })
);

const prSchema = z.object({
  departmentId: z.string().uuid().optional(),
  reason: z.string().trim().min(3).max(300),
  neededByDate: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        quantity: z.coerce.number().positive(),
        estimatedPrice: z.coerce.number().positive(),
      })
    )
    .min(1),
});

procurementRouter.post(
  '/requests',
  requirePermission(PERMISSIONS.PROCUREMENT_WRITE),
  validateBody(prSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const computedLines = req.body.lines.map((l: { itemId: string; quantity: number; estimatedPrice: number }) => ({
      itemId: l.itemId,
      quantity: roundMoney(l.quantity),
      estimatedPrice: roundMoney(l.estimatedPrice),
      lineTotal: roundMoney(l.quantity * l.estimatedPrice),
    }));
    const totalAmount = roundMoney(computedLines.reduce((s: number, l: { lineTotal: number }) => s + l.lineTotal, 0));

    const pr = await prisma.$transaction(async (tx) => {
      const created = await tx.purchaseRequest.create({
        data: {
          organizationId: orgId,
          departmentId: req.body.departmentId,
          prNumber: generateDocNumber('PR'),
          requesterId: req.user!.sub,
          status: 'PENDING_APPROVAL',
          reason: req.body.reason,
          neededByDate: req.body.neededByDate ? new Date(req.body.neededByDate) : null,
          totalAmount,
          lines: { create: computedLines },
        },
        include: { lines: true },
      });
      await tx.approvalRequest.create({
        data: {
          organizationId: orgId,
          entityType: 'PURCHASE_REQUEST',
          entityId: created.id,
          entityRef: created.prNumber,
          title: `Purchase Request: ${req.body.reason}`,
          amount: totalAmount,
          status: 'PENDING',
          requestedById: req.user!.sub,
          actions: { create: [{ actorUserId: req.user!.sub, action: 'SUBMITTED' }] },
        },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'PR_CREATED',
        resourceType: 'PurchaseRequest',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: { prNumber: created.prNumber, totalAmount },
      });
      return created;
    });
    res.status(201).json({ data: pr });
  })
);

// --- Purchase Orders ---
procurementRouter.get(
  '/orders',
  requirePermission(PERMISSIONS.PROCUREMENT_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const where = { organizationId: req.user!.orgId };
    const [items, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          vendor: { select: { id: true, code: true, name: true } },
          lines: { include: { item: { select: { id: true, sku: true, name: true } } } },
        },
      }),
      prisma.purchaseOrder.count({ where }),
    ]);
    res.json({ data: items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  })
);

const poSchema = z.object({
  vendorId: z.string().uuid(),
  purchaseRequestId: z.string().uuid().optional(),
  expectedDate: z.string().optional(),
  notes: z.string().max(400).optional(),
  autoApprove: z.boolean().default(false),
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

procurementRouter.post(
  '/orders',
  requirePermission(PERMISSIONS.PROCUREMENT_WRITE),
  idempotency('create_po'),
  validateBody(poSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const computedLines = req.body.lines.map((l: { itemId: string; quantity: number; unitPrice: number }) => ({
      itemId: l.itemId,
      quantity: roundMoney(l.quantity),
      unitPrice: roundMoney(l.unitPrice),
      lineTotal: roundMoney(l.quantity * l.unitPrice),
    }));
    const totalAmount = roundMoney(computedLines.reduce((s: number, l: { lineTotal: number }) => s + l.lineTotal, 0));
    const canApprove =
      req.user!.roles.includes('SUPER_ADMIN') ||
      req.user!.permissions.includes(PERMISSIONS.APPROVAL_DECIDE);
    const status = req.body.autoApprove && canApprove && totalAmount < 5000 ? 'APPROVED' : 'PENDING_APPROVAL';

    const po = await prisma.$transaction(async (tx) => {
      const vendor = await tx.vendor.findFirst({ where: { id: req.body.vendorId, organizationId: orgId } });
      if (!vendor) throw new AppError(404, 'VENDOR_NOT_FOUND', 'Vendor not found');

      const created = await tx.purchaseOrder.create({
        data: {
          organizationId: orgId,
          vendorId: vendor.id,
          purchaseRequestId: req.body.purchaseRequestId,
          poNumber: generateDocNumber('PO'),
          expectedDate: req.body.expectedDate ? new Date(req.body.expectedDate) : null,
          status,
          notes: req.body.notes,
          totalAmount,
          createdById: req.user!.sub,
          lines: { create: computedLines },
        },
        include: { vendor: true, lines: true },
      });

      if (status === 'PENDING_APPROVAL') {
        await tx.approvalRequest.create({
          data: {
            organizationId: orgId,
            entityType: 'PURCHASE_ORDER',
            entityId: created.id,
            entityRef: created.poNumber,
            title: `Purchase Order to ${vendor.name}`,
            amount: totalAmount,
            status: 'PENDING',
            requestedById: req.user!.sub,
            actions: { create: [{ actorUserId: req.user!.sub, action: 'SUBMITTED' }] },
          },
        });
      }
      if (req.body.purchaseRequestId) {
        await tx.purchaseRequest.updateMany({
          where: { id: req.body.purchaseRequestId, organizationId: orgId },
          data: { status: 'CONVERTED' },
        });
      }
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'PO_CREATED',
        resourceType: 'PurchaseOrder',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: { poNumber: created.poNumber, totalAmount, status },
      });
      await writeOutboxEvent(tx, {
        organizationId: orgId,
        eventType: 'procurement.po.created',
        aggregateType: 'PurchaseOrder',
        aggregateId: created.id,
        payload: { poNumber: created.poNumber, totalAmount, status },
      });
      return created;
    });
    res.status(201).json({ data: po });
  })
);

// --- Goods Receipts (atomic PO + StockLedger + StockBalance + GL Accrual + Audit + Outbox) ---
procurementRouter.get(
  '/receipts',
  requirePermission(PERMISSIONS.PROCUREMENT_READ),
  asyncHandler(async (req, res) => {
    const receipts = await prisma.goodsReceipt.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { receivedDate: 'desc' },
      include: {
        purchaseOrder: { select: { poNumber: true, vendor: { select: { name: true } } } },
        warehouse: { select: { code: true, name: true } },
        lines: { include: { item: { select: { sku: true, name: true } } } },
      },
      take: 50,
    });
    res.json({ data: receipts });
  })
);

const grnSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  notes: z.string().max(300).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        quantity: z.coerce.number().positive(),
      })
    )
    .min(1),
});

procurementRouter.post(
  '/receipts',
  requirePermission(PERMISSIONS.GOODS_RECEIPT_POST),
  idempotency('create_grn'),
  validateBody(grnSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const grn = await prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({
        where: { id: req.body.purchaseOrderId, organizationId: orgId },
        include: { lines: true },
      });
      if (!po) throw new AppError(404, 'PO_NOT_FOUND', 'Purchase Order not found');
      if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
        throw new AppError(409, 'PO_NOT_RECEIVABLE', `PO status ${po.status} cannot be received`);
      }

      const warehouse = await tx.warehouse.findFirst({
        where: { id: req.body.warehouseId, organizationId: orgId },
      });
      if (!warehouse) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found');

      let totalAmount = 0;
      const grnLines: Array<{ itemId: string; quantity: number; unitCost: number; lineTotal: number }> = [];

      for (const reqLine of req.body.lines as Array<{ itemId: string; quantity: number }>) {
        const poLine = po.lines.find((l) => l.itemId === reqLine.itemId);
        if (!poLine) throw new AppError(400, 'ITEM_NOT_IN_PO', 'Item is not on this Purchase Order');
        const remaining = Number(poLine.quantity) - Number(poLine.receivedQty);
        if (reqLine.quantity > remaining + 0.001) {
          throw new AppError(400, 'OVER_RECEIPT', `Cannot receive more than remaining qty (${remaining})`);
        }
        const unitCost = Number(poLine.unitPrice);
        const lineTotal = roundMoney(reqLine.quantity * unitCost);
        totalAmount += lineTotal;
        grnLines.push({ itemId: reqLine.itemId, quantity: reqLine.quantity, unitCost, lineTotal });

        await tx.purchaseOrderLine.update({
          where: { id: poLine.id },
          data: { receivedQty: Number(poLine.receivedQty) + reqLine.quantity },
        });
      }
      totalAmount = roundMoney(totalAmount);

      const grnNumber = generateDocNumber('GRN');
      const created = await tx.goodsReceipt.create({
        data: {
          organizationId: orgId,
          purchaseOrderId: po.id,
          warehouseId: warehouse.id,
          grnNumber,
          notes: req.body.notes,
          totalAmount,
          createdById: req.user!.sub,
          lines: { create: grnLines },
        },
        include: { lines: true },
      });

      // Update StockBalance & append immutable StockLedger
      for (const gl of grnLines) {
        const bal = await tx.stockBalance.findUnique({
          where: { itemId_warehouseId: { itemId: gl.itemId, warehouseId: warehouse.id } },
        });
        const prevQty = bal ? Number(bal.quantity) : 0;
        const prevCost = bal ? Number(bal.avgUnitCost) : gl.unitCost;
        const newQty = roundMoney(prevQty + gl.quantity);
        const newAvgCost =
          newQty > 0 ? roundMoney((prevQty * prevCost + gl.quantity * gl.unitCost) / newQty) : gl.unitCost;

        await tx.stockBalance.upsert({
          where: { itemId_warehouseId: { itemId: gl.itemId, warehouseId: warehouse.id } },
          create: { itemId: gl.itemId, warehouseId: warehouse.id, quantity: newQty, avgUnitCost: newAvgCost },
          update: { quantity: newQty, avgUnitCost: newAvgCost },
        });

        await tx.stockLedger.create({
          data: {
            itemId: gl.itemId,
            warehouseId: warehouse.id,
            movementType: 'RECEIPT',
            quantity: gl.quantity,
            balanceAfter: newQty,
            unitCost: gl.unitCost,
            totalCost: gl.lineTotal,
            sourceType: 'GOODS_RECEIPT',
            sourceId: created.id,
            reference: grnNumber,
            createdById: req.user!.sub,
          },
        });
      }

      // Post GRNI accrual journal: DR Inventory (1200) / CR GRNI Clearing (2100)
      const journal = await createBalancedJournalInTx(tx, {
        organizationId: orgId,
        description: `Goods Receipt ${grnNumber} for PO ${po.poNumber}`,
        reference: grnNumber,
        sourceModule: 'GOODS_RECEIPT',
        sourceId: created.id,
        status: 'POSTED',
        createdById: req.user!.sub,
        lines: [
          { accountCode: '1200', description: 'Inventory received', debit: totalAmount, credit: 0 },
          { accountCode: '2100', description: 'GRNI accrual', debit: 0, credit: totalAmount },
        ],
      });
      await tx.goodsReceipt.update({ where: { id: created.id }, data: { journalEntryId: journal.id } });

      // Update PO status
      const updatedLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: po.id } });
      const fullyReceived = updatedLines.every((l) => Number(l.receivedQty) >= Number(l.quantity) - 0.001);
      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { status: fullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
      });

      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'GRN_POSTED',
        resourceType: 'GoodsReceipt',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: { grnNumber, poNumber: po.poNumber, totalAmount, journalEntryId: journal.id },
      });
      await writeOutboxEvent(tx, {
        organizationId: orgId,
        eventType: 'inventory.grn.posted',
        aggregateType: 'GoodsReceipt',
        aggregateId: created.id,
        payload: { grnNumber, totalAmount },
      });

      return { ...created, journalEntryId: journal.id };
    });

    res.status(201).json({ data: grn });
  })
);
