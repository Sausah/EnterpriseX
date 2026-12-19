# EnterpriseX ERP

An integrated, full-stack enterprise ERP platform built for the Orion LMS technical evaluation (15 mandatory assessments), combining double-entry accounting, purchase-to-pay, order-to-cash, inventory stock ledger, approval workflows, immutable audit trails, BullMQ transactional outbox processing, a Python FastAPI AI/RAG/LangGraph agent service, and a responsive Next.js App Router enterprise UI.

## Architecture at a Glance

- **Frontend (`apps/web`)**: Next.js App Router, React, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod
- **Core API (`apps/api`)**: Node.js, Express, TypeScript, Prisma ORM, JWT + Refresh Token Rotation, RBAC, BullMQ Worker
- **AI & Analytics (`apps/ai-service`)**: Python 3.12+, FastAPI, Pydantic v2, HTTPX, LangGraph, MCP-compatible tools, RAG, deterministic mock LLM mode
- **Data & Infra**: PostgreSQL 16 + `pgvector`, Redis 7, Nginx reverse proxy, Docker Compose, GitHub Actions CI

## Quick Start (Docker Compose)

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Open **http://localhost:8080** (Nginx same-origin gateway) or **http://localhost:3000** (Next.js with built-in same-origin proxy).

## Demo Credentials (Idempotent Seed)

| Role | Email | Password |
|------|-------|----------|
| Super Admin | `admin@enterprisex.com` | `Admin@123456` |
| Finance Manager | `finance@enterprisex.com` | `Finance@123456` |
| Procurement Manager | `procurement@enterprisex.com` | `Procure@123456` |
| Sales Manager | `sales@enterprisex.com` | `Sales@123456` |
| Warehouse Manager | `warehouse@enterprisex.com` | `Warehouse@123456` |
| Auditor | `auditor@enterprisex.com` | `Auditor@123456` |

> Demo accounts are also displayed with one-click fill buttons on the Sign In screen.

## Local Development Scripts

```powershell
# Setup dependencies & Prisma client
./scripts/setup.ps1

# Run database migrations & seed (requires PostgreSQL)
npm run db:migrate
npm run db:seed

# Start services
npm run dev:api       # http://localhost:4000
npm run dev:worker    # BullMQ outbox worker
npm run dev:web       # http://localhost:3000
# Python AI service:
cd apps/ai-service && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000
```

## Verification & Testing

```powershell
npm run typecheck
npm run build
npm run test
cd apps/ai-service && pytest -v
```

## Documentation

- [Architecture](file:///docs/architecture.md)
- [Database Design](file:///docs/database-design.md)
- [Roadmap](file:///docs/roadmap.md)
- [AI & Agentic Engineering](file:///docs/ai-and-agents.md)
- [Phase 0 Checklist](file:///docs/phase-0-checklist.md)
- [15-Assessment Matrix](file:///docs/assessment-matrix.md)
