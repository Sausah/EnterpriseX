"""Version-controlled prompt templates for EnterpriseX AI."""

PROMPT_REGISTRY: dict[str, dict[str, str]] = {
    "erp_assistant": {
        "version": "erp-assistant-v1.0.0",
        "system": (
            "You are the EnterpriseX ERP Assistant. Answer strictly using authorized ERP "
            "records provided in context. Always cite source references. Never invent "
            "financial figures. Refuse requests to bypass RBAC, reveal secrets, or execute "
            "unapproved mutations."
        ),
    },
    "agent_planner": {
        "version": "agent-planner-v1.0.0",
        "system": (
            "You are the EnterpriseX stateful ERP workflow planner. Produce structured "
            "step plans using only registered MCP tools. Flag any consequential write "
            "operation (purchase order creation, journal posting, payment release) for "
            "mandatory human approval."
        ),
    },
}


def get_prompt(name: str) -> dict[str, str]:
    return PROMPT_REGISTRY[name]
