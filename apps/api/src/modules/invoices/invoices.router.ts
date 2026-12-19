import { Router } from 'express';
import { z } from 'zod';
import { InvoiceTypes, PERMISSIONS } from '@enterprisex/shared';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { asyncHandler, getPagination } from '../../lib/asyncHandler';
import { generateDocNumber } from '../../lib/numbering';
import { roundMoney } from '../../lib/decimal';
import { createBalancedJournalInTx } from '../../lib/accounting';
import { writeAuditLog } from '../../lib/audit';
import { AppError } from '../../middleware/errorHandler';
import { idempotency } from '../../middleware/idempotency';

export const invoicesRouter = Router();
invoicesRouter.use(requireAuth);

invoicesRouter.get(
  '/',
  requirePermission(PERMISSIONS.INVOICE_READ),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = getPagination(req.query);
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const where = { organizationId: req.user!.orgId, ...(type ? { type } : {}) };
    const [items, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          vendor: { select: { id: true, name: true } },
          customer: { select: { id: true, name: true } },
          lines: true,
        },
      }),
      prisma.invoice.count({ where }),
    ]);
    res.json({ data: items, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  })
);

const createInvoiceSchema = z.object({
  type: z.enum(InvoiceTypes),
  vendorId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  purchaseOrderId: z.string().uuid().optional(),
  salesOrderId: z.string().uuid().optional(),
  externalRef: z.string().trim().max(80).optional(),
  dueDate: z.string().optional(),
  taxRate: z.coerce.number().min(0).max(0.5).default(0),
  notes: z.string().max(300).optional(),
  postImmediately: z.boolean().default(true),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid().optional(),
        description: z.string().trim().min(2).max(200),
        quantity: z.coerce.number().positive(),
        unitPrice: z.coerce.number().positive(),
      })
    )
    .min(1),
});

invoicesRouter.post(
  '/',
  requirePermission(PERMISSIONS.INVOICE_WRITE),
  idempotency('create_invoice'),
  validateBody(createInvoiceSchema),
  asyncHandler(async (req, res) => {
    const orgId = req.user!.orgId;
    if (req.body.type === 'PURCHASE' && !req.body.vendorId) {
      throw new AppError(400, 'VENDOR_REQUIRED', 'Purchase invoice requires vendorId');
    }
    if (req.body.type === 'SALES' && !req.body.customerId) {
      throw new AppError(400, 'CUSTOMER_REQUIRED', 'Sales invoice requires customerId');
    }

    const lines = req.body.lines.map(
      (l: { itemId?: string; description: string; quantity: number; unitPrice: number }) => ({
        itemId: l.itemId,
        description: l.description,
        quantity: roundMoney(l.quantity),
        unitPrice: roundMoney(l.unitPrice),
        lineTotal: roundMoney(l.quantity * l.unitPrice),
      })
    );
    const subtotal = roundMoney(lines.reduce((s: number, l: { lineTotal: number }) => s + l.lineTotal, 0));
    const taxAmount = roundMoney(subtotal * req.body.taxRate);
    const totalAmount = roundMoney(subtotal + taxAmount);

    const canPost =
      req.user!.roles.includes('SUPER_ADMIN') ||
      req.user!.permissions.includes(PERMISSIONS.INVOICE_POST);
    const shouldPost = req.body.postImmediately && canPost;

    const invoice = await prisma.$transaction(async (tx) => {
      // Duplicate vendor invoice prevention
      if (req.body.type === 'PURCHASE' && req.body.externalRef && req.body.vendorId) {
        const dup = await tx.invoice.findFirst({
          where: {
            organizationId: orgId,
            type: 'PURCHASE',
            vendorId: req.body.vendorId,
            externalRef: req.body.externalRef,
          },
        });
        if (dup) {
          throw new AppError(409, 'DUPLICATE_VENDOR_INVOICE', `Vendor invoice ${req.body.externalRef} already exists`);
        }
      }

      const invoiceNumber = generateDocNumber(req.body.type === 'PURCHASE' ? 'PINV' : 'SINV');
      const dueDate = req.body.dueDate
        ? new Date(req.body.dueDate)
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      let journalEntryId: string | undefined;
      if (shouldPost) {
        const glLines =
          req.body.type === 'PURCHASE'
            ? [
                {
                  accountCode: req.body.purchaseOrderId ? '2100' : '6000',
                  description: req.body.purchaseOrderId ? 'GRNI clearing' : 'Operating expense',
                  debit: totalAmount,
                  credit: 0,
                },
                { accountCode: '2000', description: 'Accounts Payable', debit: 0, credit: totalAmount },
              ]
            : [
                { accountCode: '1100', description: 'Accounts Receivable', debit: totalAmount, credit: 0 },
                { accountCode: '4000', description: 'Sales Revenue', debit: 0, credit: subtotal },
                ...(taxAmount > 0
                  ? [{ accountCode: '2200', description: 'Sales Tax Payable', debit: 0, credit: taxAmount }]
                  : []),
              ];

        const je = await createBalancedJournalInTx(tx, {
          organizationId: orgId,
          description: `${req.body.type === 'PURCHASE' ? 'Vendor' : 'Customer'} Invoice ${invoiceNumber}`,
          reference: invoiceNumber,
          sourceModule: 'INVOICE',
          status: 'POSTED',
          createdById: req.user!.sub,
          lines: glLines,
        });
        journalEntryId = je.id;
      }

      const created = await tx.invoice.create({
        data: {
          organizationId: orgId,
          invoiceNumber,
          type: req.body.type,
          vendorId: req.body.vendorId,
          customerId: req.body.customerId,
          purchaseOrderId: req.body.purchaseOrderId,
          salesOrderId: req.body.salesOrderId,
          externalRef: req.body.externalRef,
          dueDate,
          status: shouldPost ? 'POSTED' : 'DRAFT',
          subtotal,
          taxAmount,
          totalAmount,
          journalEntryId,
          notes: req.body.notes,
          createdById: req.user!.sub,
          postedAt: shouldPost ? new Date() : null,
          lines: { create: lines },
        },
        include: { vendor: true, customer: true, lines: true },
      });

      if (req.body.salesOrderId) {
        await tx.salesOrder.updateMany({
          where: { id: req.body.salesOrderId, organizationId: orgId },
          data: { status: 'INVOICED' },
        });
      }

      await writeAuditLog(tx, {
        organizationId: orgId,
        actorUserId: req.user!.sub,
        action: shouldPost ? 'INVOICE_POSTED' : 'INVOICE_CREATED',
        resourceType: 'Invoice',
        resourceId: created.id,
        requestId: req.requestId,
        afterData: { invoiceNumber, type: created.type, totalAmount, journalEntryId },
      });
      return created;
    });

    res.status(201).json({ data: invoice });
  })
);
