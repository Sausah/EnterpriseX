"""Integration tests for FastAPI AI assistant, RAG, MCP tools, and agent HITL flow."""

from __future__ import annotations

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.main import app


def make_token(roles: list[str], permissions: list[str]) -> str:
    return jwt.encode(
        {
            "sub": "test-user-1",
            "orgId": "org-1",
            "email": "admin@enterprisex.com",
            "name": "Test Admin",
            "roles": roles,
            "permissions": permissions,
            "type": "access",
        },
        settings.jwt_access_secret,
        algorithm="HS256",
    )


@pytest.mark.asyncio
async def test_health_and_ready():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        h = await client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"
        r = await client.get("/ready")
        assert r.status_code == 200
        assert r.json()["status"] == "ready"


@pytest.mark.asyncio
async def test_assistant_requires_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post("/assistant/query", json={"query": "What is our cash balance?"})
        assert res.status_code == 401


@pytest.mark.asyncio
async def test_assistant_rag_and_feedback():
    token = make_token(["SUPER_ADMIN"], ["ai:use", "journal:read", "inventory:read"])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/assistant/query",
            headers={"Authorization": f"Bearer {token}"},
            json={"query": "Show cash balance and revenue summary"},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "mock"
        assert data["prompt_version"] == "erp-assistant-v1.0.0"
        assert len(data["sources"]) > 0
        assert data["safety_flagged"] is False

        fb = await client.post(
            "/assistant/feedback",
            headers={"Authorization": f"Bearer {token}"},
            json={"message_id": data["message_id"], "rating": 1, "comment": "Accurate"},
        )
        assert fb.status_code == 200
        assert fb.json()["ok"] is True


@pytest.mark.asyncio
async def test_assistant_streaming_sse():
    token = make_token(["SUPER_ADMIN"], ["ai:use"])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.post(
            "/assistant/stream",
            headers={"Authorization": f"Bearer {token}"},
            json={"query": "Show inventory reorder alerts"},
        )
        assert res.status_code == 200
        assert "event: meta" in res.text
        assert "event: token" in res.text
        assert "event: sources" in res.text
        assert "event: done" in res.text


@pytest.mark.asyncio
async def test_agent_workflow_hitl_approval():
    token = make_token(
        ["FINANCE_MANAGER"],
        ["ai:use", "agent:run", "agent:approve", "inventory:read", "procurement:write"],
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        run_res = await client.post(
            "/agent/runs",
            headers={"Authorization": f"Bearer {token}"},
            json={"goal": "Check low stock and replenish inventory with a purchase order"},
        )
        assert run_res.status_code == 200
        run = run_res.json()
        assert run["status"] == "AWAITING_APPROVAL"
        assert run["requires_human_approval"] is True
        assert run["proposed_action"]["type"] == "CREATE_PURCHASE_ORDER"

        dec = await client.post(
            f"/agent/runs/{run['run_id']}/decide",
            headers={"Authorization": f"Bearer {token}"},
            json={"decision": "APPROVE", "comment": "Approved by test"},
        )
        assert dec.status_code == 200
        assert dec.json()["status"] == "COMPLETED"
