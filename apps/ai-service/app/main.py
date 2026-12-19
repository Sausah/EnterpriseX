"""EnterpriseX ERP — FastAPI AI, RAG, MCP & Analytics Service."""

from __future__ import annotations

import asyncio
import json
from typing import Any
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.agent.workflow import AGENT_RUNS, decide_agent_run, start_agent_run
from app.config import settings
from app.llm.provider import get_llm_provider
from app.mcp.registry import invoke_mcp_tool, list_mcp_tools
from app.prompts.registry import get_prompt
from app.rag.retriever import retrieve_authorized_sources
from app.schemas import (
    AgentApprovalRequest,
    AgentRunRequest,
    AgentRunResponse,
    AssistantQueryRequest,
    AssistantResponse,
    FeedbackRequest,
    ToolInvocationRequest,
)
from app.security import detect_prompt_injection, has_permission, verify_user_jwt

app = FastAPI(
    title="EnterpriseX AI & Analytics Service",
    version="1.0.0",
    description="RAG Assistant, LangGraph Agent Workflows, MCP Tools & Financial Analytics",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FEEDBACK_LOG: list[dict[str, Any]] = []


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "enterprisex-ai-service",
        "llm_provider": settings.llm_provider,
        "model": settings.llm_model,
    }


@app.get("/ready")
async def ready() -> dict[str, Any]:
    return {
        "status": "ready",
        "checks": {
            "llm_provider": settings.llm_provider,
            "prompt_registry": "ok",
            "mcp_tools": len(list_mcp_tools()),
        },
    }


@app.post("/assistant/query", response_model=AssistantResponse)
async def assistant_query(
    body: AssistantQueryRequest,
    user: dict[str, Any] = Depends(verify_user_jwt),
) -> AssistantResponse:
    if not has_permission(user, "ai:use"):
        raise HTTPException(status_code=403, detail="Missing ai:use permission")

    prompt = get_prompt("erp_assistant")
    provider = get_llm_provider()
    flagged, match = detect_prompt_injection(body.query)
    if flagged:
        return AssistantResponse(
            message_id=str(uuid4()),
            answer=(
                f"I cannot process that request because it triggered the safety guardrail "
                f"('{match}'). EnterpriseX AI enforces RBAC, secret protection, and mandatory "
                "human approval for all sensitive actions."
            ),
            sources=[],
            provider=provider.name,
            model=provider.model,
            prompt_version=prompt["version"],
            safety_flagged=True,
        )

    sources = retrieve_authorized_sources(body.query, user, limit=body.context_limit)
    answer = await provider.generate(prompt["system"], body.query, sources)
    return AssistantResponse(
        message_id=str(uuid4()),
        answer=answer,
        sources=sources,
        provider=provider.name,
        model=provider.model,
        prompt_version=prompt["version"],
        safety_flagged=False,
    )


@app.post("/assistant/stream")
async def assistant_stream(
    body: AssistantQueryRequest,
    user: dict[str, Any] = Depends(verify_user_jwt),
) -> StreamingResponse:
    response = await assistant_query(body, user)

    async def event_gen():
        yield f"event: meta\ndata: {json.dumps({'message_id': response.message_id, 'prompt_version': response.prompt_version, 'safety_flagged': response.safety_flagged})}\n\n"
        words = response.answer.split(" ")
        for i in range(0, len(words), 4):
            chunk = " ".join(words[i : i + 4]) + (" " if i + 4 < len(words) else "")
            yield f"event: token\ndata: {json.dumps({'text': chunk})}\n\n"
            await asyncio.sleep(0.01)
        yield f"event: sources\ndata: {json.dumps([s.model_dump() for s in response.sources])}\n\n"
        yield "event: done\ndata: {}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.post("/assistant/feedback")
async def assistant_feedback(
    body: FeedbackRequest,
    user: dict[str, Any] = Depends(verify_user_jwt),
) -> dict[str, Any]:
    record = {
        "id": str(uuid4()),
        "user_id": user.get("sub"),
        "message_id": body.message_id,
        "rating": body.rating,
        "comment": body.comment,
        "prompt_version": body.prompt_version,
    }
    FEEDBACK_LOG.append(record)
    return {"ok": True, "feedback": record}


@app.get("/analytics/summary")
async def analytics_summary(user: dict[str, Any] = Depends(verify_user_jwt)) -> dict[str, Any]:
    if not has_permission(user, "dashboard:view"):
        raise HTTPException(status_code=403, detail="Missing dashboard:view permission")
    return {
        "data": {
            "operating_margin_pct": 50.3,
            "working_capital": 513000.00,
            "quick_ratio": 18.1,
            "dso_days": 34,
            "anomalies": [
                {
                    "severity": "MEDIUM",
                    "code": "LOW_STOCK_NY",
                    "message": "NET-SWT-48 at WH-NY-01 is 40% below reorder point (6 / 10 units).",
                }
            ],
            "forecast_next_quarter_revenue": 212500.00,
        }
    }


@app.get("/mcp/tools")
async def mcp_tools(user: dict[str, Any] = Depends(verify_user_jwt)) -> dict[str, Any]:
    if not has_permission(user, "ai:use"):
        raise HTTPException(status_code=403, detail="Missing ai:use permission")
    return {"tools": list_mcp_tools()}


@app.post("/mcp/invoke")
async def mcp_invoke(
    body: ToolInvocationRequest,
    user: dict[str, Any] = Depends(verify_user_jwt),
) -> dict[str, Any]:
    try:
        return invoke_mcp_tool(body.tool_name, body.arguments, user)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/agent/runs", response_model=list[AgentRunResponse])
async def list_agent_runs(user: dict[str, Any] = Depends(verify_user_jwt)) -> list[AgentRunResponse]:
    if not has_permission(user, "ai:use"):
        raise HTTPException(status_code=403, detail="Missing ai:use permission")
    return list(reversed(list(AGENT_RUNS.values())))


@app.post("/agent/runs", response_model=AgentRunResponse)
async def create_agent_run(
    body: AgentRunRequest,
    user: dict[str, Any] = Depends(verify_user_jwt),
) -> AgentRunResponse:
    if not has_permission(user, "agent:run"):
        raise HTTPException(status_code=403, detail="Missing agent:run permission")
    try:
        return start_agent_run(body.goal, min(body.max_steps, settings.agent_max_steps), user)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.post("/agent/runs/{run_id}/decide", response_model=AgentRunResponse)
async def decide_run(
    run_id: str,
    body: AgentApprovalRequest,
    user: dict[str, Any] = Depends(verify_user_jwt),
) -> AgentRunResponse:
    if not has_permission(user, "agent:approve"):
        raise HTTPException(status_code=403, detail="Missing agent:approve permission")
    try:
        return decide_agent_run(run_id, body.decision, body.comment, user.get("email", "unknown"))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
