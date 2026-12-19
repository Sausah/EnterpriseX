# EnterpriseX ERP — Database Design

## Authoritative Store: PostgreSQL 16 + `pgvector`

Schema source of truth: [schema.prisma](file:///c:/Users/saurabh/OneDrive/Desktop/EnterpriseX_Projec/apps/api/prisma/schema.prisma)  
Initial SQL migration: [migration.sql](file:///c:/Users/saurabh/OneDrive/Desktop/EnterpriseX_Projec/apps/api/prisma/migrations/20261219000000_init/migration.sql)

## Domain Entity Groups

1. **Organization & Security**
   - `Organization`, `Branch`, `Department`, `Warehouse`
   - `User`, `Role`, `Permission`, `RolePermission`, `UserRole`
   - `RefreshToken` (family-based rotation + revocation)
   - `IdempotencyKey` (scoped per user + route + key)
   - `AuditLog` (append-only actor, action, resource, before/after JSON, request ID)
   - `OutboxEvent` (transactional outbox for BullMQ worker)
   - `Notification`
2. **Accounting & Finance**
   - `Account` (hierarchical Chart of Accounts: `ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `EXPENSE`)
   - `JournalEntry` + `JournalLine` (`DRAFT` -> `POSTED` / `REVERSED`, strictly balanced)
3. **Procurement (P2P)**
   - `Vendor`
   - `PurchaseRequest` + `PurchaseRequestLine`
   - `PurchaseOrder` + `PurchaseOrderLine`
   - `GoodsReceipt` + `GoodsReceiptLine` (triggers stock ledger + balance updates + accrual journal)
4. **Inventory**
   - `Item` (SKU, unit of measure, reorder point, standard cost, selling price)
   - `StockBalance` (unique per `itemId` + `warehouseId`)
   - `StockLedger` (immutable movement ledger: `RECEIPT`, `ISSUE`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `TRANSFER`)
5. **Sales (O2C)**
   - `Customer`
   - `SalesOrder` + `SalesOrderLine`
6. **Invoicing & Payments**
   - `Invoice` + `InvoiceLine` (`PURCHASE` | `SALES`, linked to PO/GRN or SO, unique `invoiceNumber` & duplicate prevention)
   - `Payment` (unique reference, prevents overpayment, posts atomic AR/AP GL journal)
7. **Workflows & AI**
   - `ApprovalRequest` + `ApprovalAction`
   - `DocumentEmbedding` (pgvector-compatible embedding metadata & text chunks scoped by `organizationId` and `permissionScope`)
   - `AiFeedback` (user ratings/comments on AI responses)
   - `AgentRun` + `AgentCheckpoint` (stateful workflow execution log & HITL approval state)

## Consistency Guarantees

- **Purchase-to-Pay**: Goods Receipt posts `StockLedger` + updates `StockBalance` + updates `PurchaseOrderLine.receivedQty` + posts GRNI accrual `JournalEntry` + writes `AuditLog` + writes `OutboxEvent` in a single Prisma `$transaction`.
- **Vendor Invoice Posting**: Validates 3-way match tolerances, prevents duplicate vendor invoice numbers, posts `DR GRNI / CR Accounts Payable`, links `journalEntryId`, and audits atomically.
- **Payment Processing**: Validates remaining invoice balance, prevents overpayment/duplicate payment via `Idempotency-Key` + unique ref, updates invoice `paidAmount`/`status`, posts `DR AP / CR Cash` (vendor) or `DR Cash / CR AR` (customer) atomically.
