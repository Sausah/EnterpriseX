export const AccountTypes = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;
export type AccountType = (typeof AccountTypes)[number];

export const JournalStatuses = ['DRAFT', 'POSTED', 'REVERSED'] as const;
export type JournalStatus = (typeof JournalStatuses)[number];

export const DocumentStatuses = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'POSTED', 'CANCELLED', 'CLOSED'] as const;
export type DocumentStatus = (typeof DocumentStatuses)[number];

export const InvoiceTypes = ['PURCHASE', 'SALES'] as const;
export type InvoiceType = (typeof InvoiceTypes)[number];

export const PaymentDirections = ['OUTBOUND', 'INBOUND'] as const;
export type PaymentDirection = (typeof PaymentDirections)[number];

export const StockMovementTypes = ['RECEIPT', 'ISSUE', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'TRANSFER'] as const;
export type StockMovementType = (typeof StockMovementTypes)[number];

export const ApprovalStatuses = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ApprovalStatus = (typeof ApprovalStatuses)[number];
