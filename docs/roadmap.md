# EnterpriseX ERP — Implementation Roadmap

| Phase | Scope | Assessments | Key Deliverables |
|-------|-------|-------------|------------------|
| Phase 0 | Foundation & Architecture | Prep | Monorepo, Docker Compose, Nginx, CI, env templates, docs, verification checklist |
| Phase 1 | Identity, Org, RBAC & Audit | 01–04 | Prisma schema/migration/seed, JWT + refresh rotation, Org/Branch/Dept/Warehouse, Users/Roles, Audit trail |
| Phase 2 | Core Accounting & Reports | 05–06 | Chart of Accounts, balanced double-entry Journal Entries, Trial Balance, Income Statement, Balance Sheet |
| Phase 3 | Procurement & Approvals | 07–08 | Vendors, Purchase Requests, Purchase Orders, Goods Receipts, Approval Workflows |
| Phase 4 | Inventory, Sales, Invoicing & Payments | 09–10 | Items, Stock Ledger & Balances, Customers, Sales Orders, Purchase/Sales Invoices, Payments, Outbox/BullMQ worker |
| Phase 5 | FastAPI AI, RAG & LangGraph | 11–12 | Provider-agnostic LLM (mock default), RAG + citations, SSE streaming, feedback, MCP tools, LangGraph HITL agent |
| Phase 6 | Next.js Enterprise Frontend | 13–14 | Login/Register (same-origin proxy, demo buttons), Executive Dashboard, all 20 ERP modules, AI Assistant, Agent Console |
| Phase 7 | Verification, Testing & Capstone | 15 | TypeScript checks, API/Supertest tests, Python pytest (incl. safety & prompt injection), RTL tests, Playwright E2E config, Git commit |
