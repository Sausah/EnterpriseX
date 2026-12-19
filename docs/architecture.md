# EnterpriseX ERP — System Architecture

## 1. High-Level Architecture

EnterpriseX follows a clean, modular monorepo architecture with strict service boundaries:

- **`apps/web` (Next.js App Router + React + TypeScript + Tailwind CSS)**:
  - Presentation layer, forms (React Hook Form + Zod), server state caching (TanStack Query), responsive enterprise navigation, charts, AI streaming assistant, and agentic approval console.
  - Same-origin API rewrites (`/api/v1/*` -> Express API, `/ai/*` -> FastAPI AI service) eliminate CORS/cookie issues across local and containerized deployments.
- **`apps/api` (Node.js + Express + TypeScript + Prisma ORM)**:
  - Authoritative owner of all ERP business transactions, authentication (JWT + rotating refresh tokens), RBAC, double-entry accounting, procurement, inventory ledger, sales, invoicing, payments, approval workflows, audit logging, and transactional outbox publishing.
- **`apps/api/src/worker.ts` (BullMQ Background Worker)**:
  - Processes transactional outbox events reliably via Redis/BullMQ with idempotency, retries, and dead-letter logging.
- **`apps/ai-service` (Python 3.12+ + FastAPI + Pydantic v2 + LangGraph + HTTPX)**:
  - Owns analytics processing, financial anomaly detection, provider-agnostic LLM integration, deterministic mock mode for tests/demos, RAG retrieval with pgvector-compatible embeddings, MCP-compatible tools, and stateful LangGraph agent workflows with human-in-the-loop approval.
  - Never duplicates authoritative ERP business tables; calls Express REST APIs with the caller's authorized context.
- **`packages/shared` (TypeScript + Zod)**:
  - Shared enums, RBAC permission keys, and validation contracts shared across backend and frontend.

```mermaid
flowchart LR
    User["Browser / Client"] --> Nginx["Nginx Reverse Proxy (:8080)"]
    Nginx -->|"/"| Web["Next.js Web (:3000)"]
    Nginx -->|"/api/v1/*"| API["Express Core API (:4000)"]
    Nginx -->|"/ai/*"| AI["FastAPI AI Service (:8000)"]
    API --> PG["PostgreSQL + pgvector (:5432)"]
    API --> Redis["Redis (:6379)"]
    Worker["BullMQ Worker"] --> Redis
    Worker --> PG
    AI -->|"Authorized HTTPX"| API
    AI -->|"Read Embeddings"| PG
```

## 2. Core Engineering Principles

1. **Single source of truth**: PostgreSQL is the authoritative store for ERP records. Express owns mutations.
2. **Financial integrity**: Every posted journal enforces `SUM(debit) == SUM(credit)` using fixed-scale decimal arithmetic inside an atomic database transaction.
3. **Stock ledger integrity**: Every stock quantity change appends an immutable `StockLedger` entry inside the same transaction as the `StockBalance` update.
4. **Idempotency**: Retryable mutation endpoints accept `Idempotency-Key` headers backed by the `IdempotencyKey` table.
5. **Security**: Short-lived JWT access tokens + rotating `HttpOnly` refresh cookies backed by hashed database records (`RefreshToken`). Token reuse outside a short grace window revokes the entire token family.
6. **Human-in-the-loop AI**: Consequential agent actions (e.g., creating purchase orders or posting journals) halt at a checkpoint and require explicit human approval before executing via the Core API.
7. **Observability**: Every request carries `X-Request-ID`, structured JSON logs, consistent error envelopes, and `/health` + `/ready` probes.
