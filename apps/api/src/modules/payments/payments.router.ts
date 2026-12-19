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
import { createBalancedJournalInTx } from '../../lib/accounting';
import { writeAuditLog, writeOutboxEvent } from '../../lib/audit';
import { AppError } from '../../middleware/errorHandler';
import { idempotency } from '../../middleware/idempotency';

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

paymentsRouter.get(
  '/',
  requirePermission(PERMISSIONS.PAYMENT_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const where = { organizationId: req.user!.orgId };
    const [items, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        skip,
        take,
        orderBy: { paymentDate: 'desc' },
        include: {
          invoice: {
            select: {
              invoiceNumber: true,
              type: true,
              vendor: { select: { name: true } },
              customer: { select: { name: true } },
            },
          },
        },
      }),
      prisma.payment.count({ where }),
    ]);
    res.json({ data: items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  })
);

const createPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  method: z.enum(['BANK_TRANSFER', 'ACH', 'WIRE', 'CARD', 'CHECK']).default('BANK_TRANSFER'),
  reference: z.string().trim().max(100).optional(),
  notes: z.string().max(300).optional(),
});

paymentsRouter.post(
  '/',
  requirePermission(PERMISSIONS.PAYMENT_POST),
  idempotency('create_payment'),
  validateBody(createPaymentSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    const payment = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: req.body.invoiceId, organizationId: orgId },
      });
      if (!invoice) throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
      if (!['POSTED', 'PARTIALLY_PAID'].includes(invoice.status)) {
        throw new AppError(409, 'INVOICE_NOT_PAYABLE', `Invoice in status ${invoice.status} cannot be paid`);
      }

      const remaining = roundMoney(Number(invoice.totalAmount) - Number(invoice.paidAmount));
      const payAmt = roundMoney(req.body.amount);
      if (payAmt > remaining + 0.001) {
        throw new AppError(400, 'OVERPAYMENT', `Payment amount (${payAmt}) exceeds remaining balance (${remaining})`);
      }

      if (req.body.reference) {
        const dup = await tx.payment.findFirst({
          where: { organizationId: orgId, reference: req.body.reference },
        });
        if (dup) {
          throw new AppError(409, 'DUPLICATE_PAYMENT_REF', `Payment reference ${req.body.reference} already processed`);
        }
      }

      const direction = invoice.type === 'PURCHASE' ? 'OUTBOUND' : 'INBOUND';
      const paymentNumber = generateDocNumber('PAY');

      const glLines =
        direction === 'OUTBOUND'
          ? [
              { accountCode: '2000', description: 'Accounts Payable settlement', debit: payAmt, credit: 0 },
              { accountCode: '1000', description: 'Cash outflow', debit: 0, credit: payAmt },
            ]
          : [
              { accountCode: '1000', description: 'Cash receipt', debit: payAmt, credit: 0 },
              { accountCode: '1100', description: 'Accounts Receivable settlement', debit: 0, credit: payAmt },
            ];

      const je = await createBalancedJournalInTx(tx, {
        organizationId: orgId,
        description: `Payment ${paymentNumber} for Invoice ${invoice.invoiceNumber}`,
        reference: paymentNumber,
        sourceModule: 'PAYMENT',
        status: 'POSTED',
        createdById: req.user!.sub,
        lines: glLines,
      });

      const created = await tx.payment.create({
        data: {
          organizationId: orgId,
          paymentNumber,
          invoiceId: invoice.id,
          direction,
          amount: payAmt,
          method: req.body.method,
          reference: req.body.reference,
          status: 'POSTED',
          journalEntryId: je.id,
          notes: req.body.notes,
          createdById: req.user!.sub,
        },
      });

      const newPaid = roundMoney(Number(invoice.paidAmount) + payAmt);
      const nextStatus = newPaid >= Number(invoice.totalAmount) - 0.001 ? 'PAID' : 'PARTIALLY_PAID';
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidAmount: newPaid, status: nextStatus },
      });

      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: 'PAYMENT_POSTED',
        resourceType: 'Payment',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: { paymentNumber, invoiceNumber: invoice.invoiceNumber, amount: payAmt, direction },
      });
      await writeOutboxEvent(tx, {
        organizationId: orgId,
        eventType: 'finance.payment.posted',
        aggregateType: 'Payment',
        aggregateId: created.id,
        payload: { paymentNumber, amount: payAmt, direction },
      });

      return created;
    });

    res.status(201).json({ data: payment });
  })
);
