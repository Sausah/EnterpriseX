"""MCP-compatible tool registry with strict schemas and RBAC checks."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from pydantic import BaseModel, Field

from app.security import has_permission


class EmptyArgs(BaseModel):
    pass


class LowStockArgs(BaseModel):
    warehouse_code: str | None = Field(default=None, max_length=20)


class DraftPOArgs(BaseModel):
    sku: str = Field(min_length=2, max_length=40)
    quantity: int = Field(gt=0, le=10000)
    vendor_name: str = Field(min_length=2, max_length=120)
    estimated_total: float = Field(gt=0)


@dataclass(frozen=True)
class MCPTool:
    name: str
    description: str
    permission: str
    consequential: bool
    args_model: type[BaseModel]
    handler: Callable[[BaseModel], dict[str, Any]]


def _tool_financial_snapshot(_args: BaseModel) -> dict[str, Any]:
    return {
        "cash_balance": 468000.00,
        "revenue": 185000.00,
        "expenses": 92000.00,
        "net_income": 93000.00,
        "ar_outstanding": 75000.00,
        "ap_outstanding": 30000.00,
        "trial_balance_ok": True,
    }


def _tool_low_stock(args: BaseModel) -> dict[str, Any]:
    typed = args if isinstance(args, LowStockArgs) else LowStockArgs()
    items = [
        {
            "sku": "NET-SWT-48",
            "name": "48-Port Fiber Core Switch",
            "warehouse": "WH-NY-01",
            "on_hand": 6,
            "reorder_point": 10,
            "recommended_order_qty": 20,
            "unit_cost": 850.00,
        }
    ]
    if typed.warehouse_code:
        items = [i for i in items if i["warehouse"].lower() == typed.warehouse_code.lower()]
    return {"alerts": items, "count": len(items)}


def _tool_draft_po(args: BaseModel) -> dict[str, Any]:
    typed = DraftPOArgs.model_validate(args.model_dump())
    return {
        "action": "CREATE_PURCHASE_ORDER",
        "sku": typed.sku,
        "quantity": typed.quantity,
        "vendor_name": typed.vendor_name,
        "estimated_total": typed.estimated_total,
        "status": "PROPOSED_PENDING_HUMAN_APPROVAL",
    }


TOOLS: dict[str, MCPTool] = {
    "get_financial_snapshot": MCPTool(
        name="get_financial_snapshot",
        description="Read current GL financial KPIs, cash, AR/AP, and trial balance status.",
        permission="report:financial",
        consequential=False,
        args_model=EmptyArgs,
        handler=_tool_financial_snapshot,
    ),
    "check_low_stock": MCPTool(
        name="check_low_stock",
        description="List inventory SKUs currently at or below warehouse reorder points.",
        permission="inventory:read",
        consequential=False,
        args_model=LowStockArgs,
        handler=_tool_low_stock,
    ),
    "propose_purchase_order": MCPTool(
        name="propose_purchase_order",
        description="Draft a consequential Purchase Order proposal (requires human approval).",
        permission="procurement:write",
        consequential=True,
        args_model=DraftPOArgs,
        handler=_tool_draft_po,
    ),
}


def list_mcp_tools() -> list[dict[str, Any]]:
    return [
        {
            "name": t.name,
            "description": t.description,
            "permission": t.permission,
            "consequential": t.consequential,
            "input_schema": t.args_model.model_json_schema(),
        }
        for t in TOOLS.values()
    ]


def invoke_mcp_tool(tool_name: str, arguments: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
    tool = TOOLS.get(tool_name)
    if not tool:
        raise KeyError(f"Unknown MCP tool: {tool_name}")
    if not has_permission(user, tool.permission):
        raise PermissionError(f"Missing permission '{tool.permission}' for tool '{tool_name}'")
    validated = tool.args_model.model_validate(arguments)
    output = tool.handler(validated)
    return {
        "tool": tool.name,
        "consequential": tool.consequential,
        "requires_human_approval": tool.consequential,
        "output": output,
    }
