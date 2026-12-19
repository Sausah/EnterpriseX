# Phase 0 Verification Checklist

- [x] Verify development prerequisites (`node`, `npm`, `python`, `pip`, `git`, `docker`)
- [x] Initialize Git repository
- [x] Create monorepo workspace (`packages/shared`, `apps/api`, `apps/ai-service`, `apps/web`)
- [x] Prepare root configuration files (`package.json`, `tsconfig.base.json`, `.gitignore`, `.editorconfig`)
- [x] Prepare Docker Compose stack (`postgres` with pgvector, `redis`, `api`, `worker`, `ai-service`, `web`, `nginx`)
- [x] Prepare Nginx reverse proxy config (same-origin routing for web, API, SSE AI streaming)
- [x] Prepare PostgreSQL initialization SQL (`pgvector`, `uuid-ossp`)
- [x] Prepare `.env.example` with safe placeholder values (no real secrets)
- [x] Create GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Create architecture, database design, roadmap, AI, and assessment matrix docs
- [x] Create cross-platform setup scripts (`scripts/setup.ps1`, `scripts/setup.sh`)
