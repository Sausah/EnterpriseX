import { Router } from 'express';
import { z } from 'zod';
import { AccountTypes, PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';
import { createBalancedJournalInTx } from '../../lib/accounting';
import { writeAuditLog } from '../../lib/audit';
import { AppError } from '../../middleware/errorHandler';
import { roundMoney } from '../../lib/decimal';

export const accountingRouter = Router();
accountingRouter.use(requireAuth);

// Chart of Accounts
accountingRouter.get(
  '/accounts',
  requirePermission(PERMISSIONS.ACCOUNT_READ),
  asyncHandler(async (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const accounts = await prisma.account.findMany({
      where: {
        organizationId: req.user!.orgId,
        ...(type ? { type } : {}),
      },
      orderBy: { code: 'asc' },
    });
    res.json({ data: accounts });
  })
);

const createAccountSchema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  type: z.enum(AccountTypes),
  parentId: z.string().uuid().optional(),
  description: z.string().max(300).optional(),
});

accountingRouter.post(
  '/accounts',
  requirePermission(PERMISSIONS.ACCOUNT_WRITE),
  validateBody(createAccountSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const account = await prisma.$transaction(async (tx) => {
      const created = await tx.account.create({
        data: { ...req.body, organizationId: orgId },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'ACCOUNT_CREATED',
        resourceType: 'Account',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: created,
      });
      return created;
    });
    res.status(201).json({ data: account });
  })
);

// Journal Entries
accountingRouter.get(
  '/journals',
  requirePermission(PERMISSIONS.JOURNAL_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const where = {
      organizationId: req.user!.orgId,
      ...(status ? { status } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.journalEntry.findMany({
        where,
        skip,
        take,
        orderBy: { entryDate: 'desc' },
        include: {
          lines: {
            include: { account: { select: { id: true, code: true, name: true, type: true } } },
          },
        },
      }),
      prisma.journalEntry.count({ where }),
    ]);
    res.json({
      data: items,
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  })
);

const createJournalSchema = z.object({
  entryDate: z.string().datetime().optional(),
  reference: z.string().max(100).optional(),
  description: z.string().trim().min(3).max(300),
  postImmediately: z.boolean().default(false),
  lines: z
    .array(
      z.object({
        accountId: z.string().uuid().optional(),
        accountCode: z.string().optional(),
        description: z.string().max(200).optional(),
        debit: z.coerce.number().min(0).default(0),
        credit: z.coerce.number().min(0).default(0),
      })
    )
    .min(2),
});

accountingRouter.post(
  '/journals',
  requirePermission(PERMISSIONS.JOURNAL_WRITE),
  validateBody(createJournalSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const canPost =
      req.user!.roles.includes('SUPER_ADMIN') ||
      req.user!.permissions.includes(PERMISSIONS.JOURNAL_POST);
    const status = req.body.postImmediately && canPost ? 'POSTED' : 'DRAFT';

    const entry = await prisma.$transaction(async (tx) => {
      const je = await createBalancedJournalInTx(tx, {
        organizationId: orgId,
        description: req.body.description,
        reference: req.body.reference,
        sourceModule: 'MANUAL',
        status,
        entryDate: req.body.entryDate ? new Date(req.body.entryDate) : new Date(),
        createdById: req.user!.sub,
        lines: req.body.lines,
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: status === 'POSTED' ? 'JOURNAL_POSTED' : 'JOURNAL_CREATED',
        resourceType: 'JournalEntry',
        resourceId: je.id,
        requestId: req.requestId,
        afterData: { entryNumber: je.entryNumber, totalDebit: je.totalDebit, status },
      });
      return je;
    });
    res.status(201).json({ data: entry });
  })
);

accountingRouter.post(
  '/journals/:id/post',
  requirePermission(PERMISSIONS.JOURNAL_POST),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const id = String(req.params.id);
    const updated = await prisma.$transaction(async (tx) => {
      const je = await tx.journalEntry.findFirst({
        where: { id, organizationId: orgId },
        include: { lines: true },
      });
      if (!je) throw new AppError(404, 'JOURNAL_NOT_FOUND', 'Journal entry not found');
      if (je.status !== 'DRAFT') {
        throw new AppError(409, 'INVALID_STATUS', `Cannot post journal in status ${je.status}`);
      }
      if (Number(je.totalDebit) !== Number(je.totalCredit) || Number(je.totalDebit) <= 0) {
        throw new AppError(400, 'UNBALANCED_JOURNAL', 'Journal must balance before posting');
      }
      const resJe = await tx.journalEntry.update({
        where: { id: je.id },
        data: { status: 'POSTED', postedAt: new Date() },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'JOURNAL_POSTED',
        resourceType: 'JournalEntry',
        resourceId: je.id,
        requestId: req.requestId,
      });
      return resJe;
    });
    res.json({ data: updated });
  })
);

accountingRouter.post(
  '/journals/:id/reverse',
  requirePermission(PERMISSIONS.JOURNAL_POST),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const id = String(req.params.id);
    const reversal = await prisma.$transaction(async (tx) => {
      const je = await tx.journalEntry.findFirst({
        where: { id, organizationId: orgId },
        include: { lines: true },
      });
      if (!je) throw new AppError(404, 'JOURNAL_NOT_FOUND', 'Journal entry not found');
      if (je.status !== 'POSTED') {
        throw new AppError(409, 'INVALID_STATUS', 'Only POSTED journals can be reversed');
      }
      const rev = await createBalancedJournalInTx(tx, {
        organizationId: orgId,
        description: `Reversal of ${je.entryNumber}: ${je.description}`,
        reference: je.entryNumber,
        sourceModule: 'REVERSAL',
        sourceId: je.id,
        status: 'POSTED',
        createdById: req.user!.sub,
        lines: je.lines.map((l) => ({
          accountId: l.accountId,
          description: `Reversal: ${l.description ?? ''}`,
          debit: Number(l.credit),
          credit: Number(l.debit),
        })),
      });
      await tx.journalEntry.update({
        where: { id: je.id },
        data: { status: 'REVERSED' },
      });
      await tx.journalEntry.update({
        where: { id: rev.id },
        data: { reversalOfId: je.id },
      });
      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'JOURNAL_REVERSED',
        resourceType: 'JournalEntry',
        resourceId: je.id,
        requestId: req.requestId,
        afterData: { reversalEntryNumber: rev.entryNumber },
      });
      return rev;
    });
    res.status(201).json({ data: reversal });
  })
);

// Financial Reports: Trial Balance, Income Statement, Balance Sheet
async function computeAccountBalances(orgId: string) {
  const [accounts, lines] = await Promise.all([
    prisma.account.findMany({ where: { organizationId: orgId }, orderBy: { code: 'asc' } }),
    prisma.journalLine.findMany({
      where: {
        journalEntry: { organizationId: orgId, status: { in: ['POSTED', 'REVERSED'] } },
      },
      select: { accountId: true, debit: true, credit: true },
    }),
  ]);

  const map = new Map<string, { debit: number; credit: number }>();
  for (const l of lines) {
    const cur = map.get(l.accountId) ?? { debit: 0, credit: 0 };
    cur.debit += Number(l.debit);
    cur.credit += Number(l.credit);
    map.set(l.accountId, cur);
  }

  return accounts.map((a) => {
    const agg = map.get(a.id) ?? { debit: 0, credit: 0 };
    const debit = roundMoney(agg.debit);
    const credit = roundMoney(agg.credit);
    const normalBalance =
      a.type === 'ASSET' || a.type === 'EXPENSE'
        ? roundMoney(debit - credit)
        : roundMoney(credit - debit);
    return {
      accountId: a.id,
      code: a.code,
      name: a.name,
      type: a.type,
      debit,
      credit,
      balance: normalBalance,
    };
  });
}

accountingRouter.get(
  '/reports/trial-balance',
  requirePermission(PERMISSIONS.REPORT_FINANCIAL),
  asyncHandler(async (req, res) => {
    const rows = await computeAccountBalances(req.user!.orgId);
    const totalDebit = roundMoney(rows.reduce((s, r) => s + r.debit, 0));
    const totalCredit = roundMoney(rows.reduce((s, r) => s + r.credit, 0));
    res.json({
      data: {
        rows,
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
        generatedAt: new Date().toISOString(),
      },
    });
  })
);

accountingRouter.get(
  '/reports/income-statement',
  requirePermission(PERMISSIONS.REPORT_FINANCIAL),
  asyncHandler(async (req, res) => {
    const rows = await computeAccountBalances(req.user!.orgId);
    const revenue = rows.filter((r) => r.type === 'REVENUE');
    const expenses = rows.filter((r) => r.type === 'EXPENSE');
    const totalRevenue = roundMoney(revenue.reduce((s, r) => s + r.balance, 0));
    const totalExpenses = roundMoney(expenses.reduce((s, r) => s + r.balance, 0));
    res.json({
      data: {
        revenue,
        expenses,
        totalRevenue,
        totalExpenses,
        netIncome: roundMoney(totalRevenue - totalExpenses),
        generatedAt: new Date().toISOString(),
      },
    });
  })
);

accountingRouter.get(
  '/reports/balance-sheet',
  requirePermission(PERMISSIONS.REPORT_FINANCIAL),
  asyncHandler(async (req, res) => {
    const rows = await computeAccountBalances(req.user!.orgId);
    const assets = rows.filter((r) => r.type === 'ASSET');
    const liabilities = rows.filter((r) => r.type === 'LIABILITY');
    const equity = rows.filter((r) => r.type === 'EQUITY');
    const revenueTotal = rows.filter((r) => r.type === 'REVENUE').reduce((s, r) => s + r.balance, 0);
    const expenseTotal = rows.filter((r) => r.type === 'EXPENSE').reduce((s, r) => s + r.balance, 0);
    const retainedEarningsCurrent = roundMoney(revenueTotal - expenseTotal);

    const totalAssets = roundMoney(assets.reduce((s, r) => s + r.balance, 0));
    const totalLiabilities = roundMoney(liabilities.reduce((s, r) => s + r.balance, 0));
    const totalEquity = roundMoney(
      equity.reduce((s, r) => s + r.balance, 0) + retainedEarningsCurrent
    );
    res.json({
      data: {
        assets,
        liabilities,
        equity,
        retainedEarningsCurrent,
        totalAssets,
        totalLiabilities,
        totalEquity,
        totalLiabilitiesAndEquity: roundMoney(totalLiabilities + totalEquity),
        isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01,
        generatedAt: new Date().toISOString(),
      },
    });
  })
);
