import { Router } from 'express';
import { PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { asyncHandler } from '../../lib/asyncHandler';
import { roundMoney } from '../../lib/decimal';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get(
  '/summary',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const [
      pendingApprovals,
      openPOs,
      openSOs,
      invoices,
      balances,
      journalLines,
      recentAudits,
      lowStockItems,
    ] = await Promise.all([
      prisma.approvalRequest.count({ where: { organizationId: orgId, status: 'PENDING' } }),
      prisma.purchaseOrder.count({
        where: { organizationId: orgId, status: { in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_RECEIVED'] } },
      }),
      prisma.salesOrder.count({
        where: { organizationId: orgId, status: { in: ['DRAFT', 'CONFIRMED'] } },
      }),
      prisma.invoice.findMany({
        where: { organizationId: orgId },
        select: { type: true, status: true, totalAmount: true, paidAmount: true },
      }),
      prisma.stockBalance.findMany({
        where: { item: { organizationId: orgId } },
        include: { item: { select: { sku: true, name: true, reorderPoint: true } }, warehouse: { select: { code: true } } },
      }),
      prisma.journalLine.findMany({
        where: { journalEntry: { organizationId: orgId, status: { in: ['POSTED', 'REVERSED'] } } },
        include: { account: { select: { code: true, type: true } } },
      }),
      prisma.auditLog.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { actor: { select: { name: true, email: true } } },
      }),
      prisma.item.count({ where: { organizationId: orgId, isActive: true } }),
    ]);

    let revenue = 0;
    let expenses = 0;
    let cashBalance = 0;
    for (const l of journalLines) {
      const dr = Number(l.debit);
      const cr = Number(l.credit);
      if (l.account.type === 'REVENUE') revenue += cr - dr;
      if (l.account.type === 'EXPENSE') expenses += dr - cr;
      if (l.account.code === '1000' || l.account.code === '1010') cashBalance += dr - cr;
    }

    const arOutstanding = roundMoney(
      invoices
        .filter((i) => i.type === 'SALES' && i.status !== 'CANCELLED')
        .reduce((s, i) => s + (Number(i.totalAmount) - Number(i.paidAmount)), 0)
    );
    const apOutstanding = roundMoney(
      invoices
        .filter((i) => i.type === 'PURCHASE' && i.status !== 'CANCELLED')
        .reduce((s, i) => s + (Number(i.totalAmount) - Number(i.paidAmount)), 0)
    );

    const inventoryValue = roundMoney(
      balances.reduce((s, b) => s + Number(b.quantity) * Number(b.avgUnitCost), 0)
    );
    const lowStockAlerts = balances
      .filter((b) => Number(b.quantity) <= Number(b.item.reorderPoint))
      .slice(0, 5)
      .map((b) => ({
        sku: b.item.sku,
        name: b.item.name,
        warehouse: b.warehouse.code,
        quantity: Number(b.quantity),
        reorderPoint: Number(b.item.reorderPoint),
      }));

    res.json({
      data: {
        kpis: {
          revenue: roundMoney(revenue),
          expenses: roundMoney(expenses),
          netIncome: roundMoney(revenue - expenses),
          cashBalance: roundMoney(cashBalance),
          arOutstanding,
          apOutstanding,
          inventoryValue,
          pendingApprovals,
          openPurchaseOrders: openPOs,
          openSalesOrders: openSOs,
          activeItems: lowStockItems,
        },
        lowStockAlerts,
        recentActivity: recentAudits.map((a) => ({
          id: a.id,
          action: a.action,
          resourceType: a.resourceType,
          actor: a.actor?.name ?? 'System',
          createdAt: a.createdAt,
        })),
        financialBreakdown: [
          { label: 'Revenue', value: roundMoney(revenue) },
          { label: 'Expenses', value: roundMoney(expenses) },
          { label: 'Net Income', value: roundMoney(revenue - expenses) },
          { label: 'AR Open', value: arOutstanding },
          { label: 'AP Open', value: apOutstanding },
          { label: 'Inventory', value: inventoryValue },
        ],
      },
    });
  })
);
