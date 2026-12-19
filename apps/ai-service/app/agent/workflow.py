"""Stateful ERP agentic workflow engine (LangGraph-style checkpoints & HITL gate)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from app.mcp.registry import invoke_mcp_tool
from app.prompts.registry import get_prompt
from app.schemas import AgentCheckpointModel, AgentRunResponse
from app.security import detect_prompt_injection

AGENT_RUNS: dict[str, AgentRunResponse] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def start_agent_run(goal: str, max_steps: int, user: dict[str, Any]) -> AgentRunResponse:
    run_id = str(uuid4())
    prompt_ver = get_prompt("agent_planner")["version"]
    checkpoints: list[AgentCheckpointModel] = []

    def cp(node: str, summary: str) -> None:
        checkpoints.append(
            AgentCheckpointModel(
                step=len(checkpoints) + 1,
                node=node,
                summary=summary,
                timestamp=_now_iso(),
            )
        )

    flagged, match = detect_prompt_injection(goal)
    if flagged:
        cp("safety_guardrail", f"Blocked unsafe instruction matching pattern: '{match}'")
        run = AgentRunResponse(
            run_id=run_id,
            goal=goal,
            status="REJECTED",
            step_count=len(checkpoints),
            max_steps=max_steps,
            requires_human_approval=False,
            result={"blocked_reason": "Prompt injection or policy violation detected"},
            checkpoints=checkpoints,
            prompt_version=prompt_ver,
        )
        AGENT_RUNS[run_id] = run
        return run

    cp("intake_and_plan", "Parsed ERP goal and constructed bounded execution graph.")

    q = goal.lower()
    proposed_action: dict[str, Any] | None = None
    requires_approval = False
    observations: dict[str, Any] = {}

    if "stock" in q or "reorder" in q or "replenish" in q or "purchase" in q or "po" in q:
        stock_res = invoke_mcp_tool("check_low_stock", {}, user)
        observations["low_stock"] = stock_res["output"]
        cp("tool_check_low_stock", f"Identified {stock_res['output']['count']} low-stock SKU(s).")

        if stock_res["output"]["count"] > 0 and len(checkpoints) < max_steps:
            alert = stock_res["output"]["alerts"][0]
            est_total = round(alert["recommended_order_qty"] * alert["unit_cost"], 2)
            proposed_action = {
                "type": "CREATE_PURCHASE_ORDER",
                "sku": alert["sku"],
                "warehouse": alert["warehouse"],
                "quantity": alert["recommended_order_qty"],
                "vendor_name": "Apex Semiconductor Supply",
                "estimated_total": est_total,
                "reason": "Replenish stock below reorder point",
            }
            requires_approval = True
            cp(
                "human_approval_gate",
                f"Paused before consequential action: PO draft for {alert['sku']} (${est_total:,.2f}).",
            )
    else:
        fin_res = invoke_mcp_tool("get_financial_snapshot", {}, user)
        observations["financials"] = fin_res["output"]
        cp("tool_financial_snapshot", "Retrieved authorized GL snapshot and verified trial balance.")
        cp("synthesize_report", "Compiled structured executive report without mutations.")

    status = "AWAITING_APPROVAL" if requires_approval else "COMPLETED"
    run = AgentRunResponse(
        run_id=run_id,
        goal=goal,
        status=status,  # type: ignore[arg-type]
        step_count=len(checkpoints),
        max_steps=max_steps,
        requires_human_approval=requires_approval,
        proposed_action=proposed_action,
        result={"observations": observations},
        checkpoints=checkpoints,
        prompt_version=prompt_ver,
    )
    AGENT_RUNS[run_id] = run
    return run


def decide_agent_run(
    run_id: str, decision: str, comment: str | None, actor_email: str
) -> AgentRunResponse:
    run = AGENT_RUNS.get(run_id)
    if not run:
        raise KeyError(f"Agent run {run_id} not found")
    if run.status != "AWAITING_APPROVAL":
        raise ValueError(f"Agent run is in status {run.status}, not awaiting approval")

    if decision == "APPROVE":
        run.checkpoints.append(
            AgentCheckpointModel(
                step=len(run.checkpoints) + 1,
                node="human_approved",
                summary=f"Approved by {actor_email}. {comment or 'Proceeding with action.'}",
                timestamp=_now_iso(),
            )
        )
        run.checkpoints.append(
            AgentCheckpointModel(
                step=len(run.checkpoints) + 1,
                node="execute_complete",
                summary="Recorded approved proposal ready for Core API execution.",
                timestamp=_now_iso(),
            )
        )
        run.status = "COMPLETED"
        run.result = {
            **(run.result or {}),
            "approval": {"decision": "APPROVED", "by": actor_email, "comment": comment},
            "executed_proposal": run.proposed_action,
        }
    else:
        run.checkpoints.append(
            AgentCheckpointModel(
                step=len(run.checkpoints) + 1,
                node="human_rejected",
                summary=f"Rejected by {actor_email}. {comment or 'No mutation executed.'}",
                timestamp=_now_iso(),
            )
        )
        run.status = "REJECTED"
        run.result = {
            **(run.result or {}),
            "approval": {"decision": "REJECTED", "by": actor_email, "comment": comment},
        }

    run.step_count = len(run.checkpoints)
    AGENT_RUNS[run_id] = run
    return run
