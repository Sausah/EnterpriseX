# Orion LMS — 15 Mandatory Assessments Traceability Matrix

| # | Assessment Area | Implementation Location | Evidence / Tests |
|---|-----------------|-------------------------|------------------|
| 01 | Architecture, Monorepo & DevOps | `docker-compose.yml`, `infra/`, `.github/workflows/ci.yml`, `docs/` | Config & CI workflow |
| 02 | Database Design & Migrations | `apps/api/prisma/schema.prisma`, `migrations/`, `seed.ts` | Relational integrity, pgvector, idempotent seed |
| 03 | Auth, JWT & Refresh Rotation | `apps/api/src/modules/auth/`, `apps/web/src/lib/api.ts` | Supertest auth rotation & reuse revocation tests |
| 04 | Org Hierarchy, RBAC & Audit Trail | `modules/org/`, `modules/users/`, `modules/audit/`, `middleware/rbac.ts` | Cross-org & forbidden RBAC tests |
| 05 | Chart of Accounts & Double-Entry GL | `apps/api/src/modules/accounting/` | Unbalanced journal rejection & reversal tests |
| 06 | Financial Reports | `apps/api/src/modules/accounting/`, `apps/web/src/app/(erp)/reports/` | Trial Balance, P&L, Balance Sheet reconciliation |
| 07 | Vendors, Purchase Requests & Orders | `apps/api/src/modules/vendors/`, `modules/procurement/` | PR -> Approval -> PO lifecycle tests |
| 08 | Approval Workflows & Governance | `apps/api/src/modules/approvals/`, `apps/web/src/app/(erp)/approvals/` | Multi-role approval & audit trail |
| 09 | Goods Receipt, Inventory & Stock Ledger | `apps/api/src/modules/inventory/`, `modules/procurement/` | Atomic GRN -> StockLedger -> GL accrual |
| 10 | Customers, Sales Orders, Invoices & Payments | `modules/customers/`, `modules/sales/`, `modules/invoices/`, `modules/payments/` | Duplicate invoice/payment prevention & idempotency |
| 11 | FastAPI Analytics, LLM Adapter & Prompts | `apps/ai-service/app/llm/`, `app/analytics/`, `app/prompts/` | pytest provider & analytics tests |
| 12 | RAG, Citations, Streaming & Feedback | `apps/ai-service/app/rag/`, `app/routers/assistant.py` | SSE streaming, citations, RBAC retrieval scoping |
| 13 | MCP Tools & Agentic Workflow (LangGraph) | `apps/ai-service/app/mcp/`, `app/agent/` | Checkpoints, bounded steps, HITL approval |
| 14 | AI Safety, Eval & Enterprise Frontend | `apps/ai-service/tests/test_safety.py`, `apps/web/` | Prompt-injection tests, RTL UI tests, Playwright E2E |
| 15 | Integration, Documentation & Capstone | `README.md`, `docs/`, all 20 ERP modules integrated | Full build, typecheck, unit/integration suite |
