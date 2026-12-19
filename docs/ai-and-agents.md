# EnterpriseX ERP — AI & Agentic Engineering

## FastAPI AI Service (`apps/ai-service`)

- **Provider-agnostic LLM layer** (`app/llm/provider.py`):
  - Default `LLM_PROVIDER=mock` provides deterministic, reproducible answers and structured outputs for tests and demonstrations without requiring external API keys.
  - Pluggable OpenAI-compatible adapter activates via environment variables (`LLM_PROVIDER=openai`, `LLM_API_KEY`, `LLM_MODEL`).
- **Version-controlled prompts** (`app/prompts/registry.py`):
  - Prompts carry explicit semantic versions (`erp-assistant-v1.0.0`, `agent-planner-v1.0.0`) returned in every response and audit record.
- **Retrieval security & prompt-injection defense** (`app/security.py`, `app/rag/retriever.py`):
  - Every RAG query filters records strictly by `organization_id` and caller RBAC permissions.
  - Heuristic & policy guardrail detects prompt-injection attempts (e.g., ignoring instructions, exfiltrating secrets, bypassing approval) and blocks unsafe tool invocations.
- **MCP-compatible tool registry** (`app/mcp/registry.py`):
  - Strict Pydantic v2 input/output schemas, permission checks, read-only vs. consequential classification, and audit logging.
- **Stateful agentic workflow engine** (`app/agent/workflow.py`):
  - Uses LangGraph (with a clean compatible state-machine runtime fallback if LangGraph wheel is unavailable) with explicit step bounds (`AGENT_MAX_STEPS`), checkpoints, and mandatory **human-in-the-loop approval** before executing consequential ERP actions.
- **SSE streaming & feedback**:
  - `/assistant/stream` streams Server-Sent Events (tokens, citations, metadata, done).
  - `/assistant/feedback` captures thumbs-up/down and comments.
