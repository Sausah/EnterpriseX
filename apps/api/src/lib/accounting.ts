import type { Prisma } from '@prisma/client';
import { AppError } from '../middleware/errorHandler';
import { isBalanced, roundMoney } from './decimal';
import { generateDocNumber } from './numbering';

export interface JournalLineInput {
  accountId?: string;
  accountCode?: string;
  description?: string;
  debit: number;
  credit: number;
}

export async function createBalancedJournalInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    description: string;
    reference?: string;
    sourceModule: string;
    sourceId?: string;
    status?: 'DRAFT' | 'POSTED';
    entryDate?: Date;
    createdById?: string | null;
    lines: JournalLineInput[];
  }
) {
  if (!params.lines || params.lines.length < 2) {
    throw new AppError(400, 'JOURNAL_MIN_LINES', 'A journal entry requires at least two lines');
  }

  for (const line of params.lines) {
    if (line.debit < 0 || line.credit < 0) {
      throw new AppError(400, 'JOURNAL_NEGATIVE_AMOUNT', 'Debit and credit amounts must be non-negative');
    }
    if (line.debit > 0 && line.credit > 0) {
      throw new AppError(400, 'JOURNAL_BOTH_SIDES', 'A line cannot contain both debit and credit values');
    }
  }

  const check = isBalanced(
    params.lines.map((l) => l.debit),
    params.lines.map((l) => l.credit)
  );
  if (!check.balanced) {
    throw new AppError(
      400,
      'UNBALANCED_JOURNAL',
      `Journal entry is not balanced: debits (${check.totalDebit.toFixed(2)}) != credits (${check.totalCredit.toFixed(2)})`
    );
  }

  const resolvedLines: Array<{
    accountId: string;
    description?: string;
    debit: number;
    credit: number;
  }> = [];

  for (const line of params.lines) {
    let accountId = line.accountId;
    if (!accountId && line.accountCode) {
      const acc = await tx.account.findUnique({
        where: { organizationId_code: { organizationId: params.organizationId, code: line.accountCode } },
      });
      if (!acc) {
        throw new AppError(400, 'ACCOUNT_NOT_FOUND', `GL account code ${line.accountCode} not found`);
      }
      accountId = acc.id;
    }
    if (!accountId) {
      throw new AppError(400, 'ACCOUNT_REQUIRED', 'Each journal line must specify an accountId or accountCode');
    }
    resolvedLines.push({
      accountId,
      description: line.description,
      debit: roundMoney(line.debit),
      credit: roundMoney(line.credit),
    });
  }

  const status = params.status ?? 'POSTED';
  return tx.journalEntry.create({
    data: {
      organizationId: params.organizationId,
      entryNumber: generateDocNumber('JE'),
      entryDate: params.entryDate ?? new Date(),
      reference: params.reference,
      description: params.description,
      sourceModule: params.sourceModule,
      sourceId: params.sourceId,
      status,
      totalDebit: check.totalDebit,
      totalCredit: check.totalCredit,
      createdById: params.createdById ?? null,
      postedAt: status === 'POSTED' ? new Date() : null,
      lines: {
        create: resolvedLines,
      },
    },
    include: {
      lines: {
        include: { account: { select: { id: true, code: true, name: true, type: true } } },
      },
    },
  });
}
