import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';
import { roundMoney } from '../../lib/decimal';
import { writeAuditLog } from '../../lib/audit';
import { AppError } from '../../middleware/errorHandler';

export const inventoryRouter = Router();
inventoryRouter.use(requireAuth);

inventoryRouter.get(
  '/items',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const where = {
      organizationId: req.user!.orgId,
      ...(search
        ? {
            OR: [
              { sku: { contains: search, mode: 'insensitive' as const } },
              { name: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      prisma.item.findMany({
        where,
        skip,
        take,
        orderBy: { sku: 'asc' },
        include: {
          stockBalances: { include: { warehouse: { select: { id: true, code: true, name: true } } } },
        },
      }),
      prisma.item.count({ where }),
    ]);
    res.json({
      data: items.map((i) => ({
        ...i,
        totalOnHand: roundMoney(i.stockBalances.reduce((s, b) => s + Number(b.quantity), 0)),
      })),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  })
);

const createItemSchema = z.object({
  sku: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().default('General'),
  unitOfMeasure: z.string().trim().default('EA'),
  standardCost: z.coerce.number().positive(),
  sellingPrice: z.coerce.number().positive(),
  reorderPoint: z.coerce.number().min(0).default(10),
});

inventoryRouter.post(
  '/items',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  validateBody(createItemSchema),
  asyncHandler(async (req, res) => {
    const item = await prisma.item.create({
      data: { ...req.body, organizationId: req.user!.orgId },
    });
    res.status(201).json({ data: item });
  })
);

inventoryRouter.get(
  '/ledger',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const itemId = typeof req.query.itemId === 'string' ? req.query.itemId : undefined;
    const movements = await prisma.stockLedger.findMany({
      where: {
        item: { organizationId: req.user!.orgId },
        ...(itemId ? { itemId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        item: { select: { sku: true, name: true } },
        warehouse: { select: { code: true, name: true } },
      },
    });
    res.json({ data: movements });
  })
);

const adjustSchema = z.object({
  itemId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  direction: z.enum(['ADJUSTMENT_IN', 'ADJUSTMENT_OUT']),
  quantity: z.coerce.number().positive(),
  notes: z.string().trim().min(3).max(250),
});

inventoryRouter.post(
  '/adjust',
  requirePermission(PERMISSIONS.INVENTORY_WRITE),
  validateBody(adjustSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.item.findFirst({ where: { id: req.body.itemId, organizationId: orgId } });
      if (!item) throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');

      const wh = await tx.warehouse.findFirst({ where: { id: req.body.warehouseId, organizationId: orgId } });
      if (!wh) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found');

      const bal = await tx.stockBalance.findUnique({
        where: { itemId_warehouseId: { itemId: item.id, warehouseId: wh.id } },
      });
      const prevQty = bal ? Number(bal.quantity) : 0;
      const delta = req.body.direction === 'ADJUSTMENT_IN' ? req.body.quantity : -req.body.quantity;
      const nextQty = roundMoney(prevQty + delta);
      if (nextQty < 0) {
        throw new AppError(400, 'INSUFFICIENT_STOCK', `Insufficient stock on hand (${prevQty})`);
      }

      const unitCost = bal ? Number(bal.avgUnitCost) || Number(item.standardCost) : Number(item.standardCost);
      await tx.stockBalance.upsert({
        where: { itemId_warehouseId: { itemId: item.id, warehouseId: wh.id } },
        create: { itemId: item.id, warehouseId: wh.id, quantity: nextQty, avgUnitCost: unitCost },
        update: { quantity: nextQty },
      });

      const entry = await tx.stockLedger.create({
        data: {
          itemId: item.id,
          warehouseId: wh.id,
          movementType: req.body.direction,
          quantity: delta,
          balanceAfter: nextQty,
          unitCost,
          totalCost: roundMoney(Math.abs(delta) * unitCost),
          sourceType: 'ADJUSTMENT',
          notes: req.body.notes,
          createdById: req.user!.sub,
        },
      });

      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'STOCK_ADJUSTED',
        resourceType: 'StockLedger',
        resourceId: entry.id,
        requestId: req.requestId,
        afterData: { sku: item.sku, delta, balanceAfter: nextQty },
      });
      return entry;
    });
    res.status(201).json({ data: result });
  })
);

inventoryRouter.get(
  '/reports/valuation',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  asyncHandler(async (req, res) => {
    const balances = await prisma.stockBalance.findMany({
      where: { item: { organizationId: req.user!.orgId } },
      include: {
        item: { select: { sku: true, name: true, category: true, reorderPoint: true } },
        warehouse: { select: { code: true, name: true } },
      },
    });
    const rows = balances.map((b) => ({
      sku: b.item.sku,
      itemName: b.item.name,
      category: b.item.category,
      warehouse: b.warehouse.code,
      quantity: Number(b.quantity),
      avgUnitCost: Number(b.avgUnitCost),
      totalValue: roundMoney(Number(b.quantity) * Number(b.avgUnitCost)),
      belowReorder: Number(b.quantity) <= Number(b.item.reorderPoint),
    }));
    res.json({
      data: {
        rows,
        totalValuation: roundMoney(rows.reduce((s, r) => s + r.totalValue, 0)),
        lowStockCount: rows.filter((r) => r.belowReorder).length,
      },
    });
  })
);
