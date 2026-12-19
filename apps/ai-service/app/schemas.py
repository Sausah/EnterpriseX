"""Pydantic v2 structured output schemas for AI assistant, RAG, MCP & Agents."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class SourceReference(BaseModel):
    id: str
    source_type: str
    title: str
    snippet: str
    score: float = Field(ge=0.0, le=1.0)


class AssistantQueryRequest(BaseModel):
    query: str = Field(min_length=2, max_length=2000)
    context_limit: int = Field(default=4, ge=1, le=10)


class AssistantResponse(BaseModel):
    message_id: str
    answer: str
    sources: list[SourceReference]
    provider: str
    model: str
    prompt_version: str
    safety_flagged: bool = False


class FeedbackRequest(BaseModel):
    message_id: str = Field(min_length=3, max_length=100)
    rating: Literal[1, -1]
    comment: str | None = Field(default=None, max_length=500)
    prompt_version: str | None = None


class AgentRunRequest(BaseModel):
    goal: str = Field(min_length=4, max_length=1000)
    max_steps: int = Field(default=6, ge=1, le=12)


class AgentApprovalRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    comment: str | None = Field(default=None, max_length=400)


class AgentCheckpointModel(BaseModel):
    step: int
    node: str
    summary: str
    timestamp: str


class AgentRunResponse(BaseModel):
    run_id: str
    goal: str
    status: Literal["RUNNING", "AWAITING_APPROVAL", "COMPLETED", "REJECTED", "FAILED"]
    step_count: int
    max_steps: int
    requires_human_approval: bool
    proposed_action: dict[str, Any] | None = None
    result: dict[str, Any] | None = None
    checkpoints: list[AgentCheckpointModel]
    prompt_version: str


class ToolInvocationRequest(BaseModel):
    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
