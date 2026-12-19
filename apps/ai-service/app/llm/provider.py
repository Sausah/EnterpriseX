"""Provider-agnostic LLM integration with deterministic mock mode."""

from __future__ import annotations

import hashlib
import math
from typing import Protocol

import httpx

from app.config import settings
from app.schemas import SourceReference


class LLMProvider(Protocol):
    name: str
    model: str

    async def generate(self, system_prompt: str, user_query: str, sources: list[SourceReference]) -> str: ...


class DeterministicMockProvider:
    name = "mock"
    model = settings.llm_model

    async def generate(self, system_prompt: str, user_query: str, sources: list[SourceReference]) -> str:
        q = user_query.lower()
        if "cash" in q or "liquidity" in q or "balance" in q:
            lead = (
                "Based on the authorized General Ledger records, EnterpriseX maintains a strong "
                "operating cash position ($468,000.00 net after Q4 collections and payroll outflows). "
                "Total open Accounts Receivable stands at $75,000.00 vs. $30,000.00 in Accounts Payable."
            )
        elif "inventory" in q or "stock" in q or "reorder" in q:
            lead = (
                "Inventory review flags item NET-SWT-48 (48-Port Fiber Core Switch) at WH-NY-01 "
                "with 6 units on hand, below its reorder point of 10 units. Draft Purchase Order "
                "PO-202612-000101 (20 units, $17,000.00) is pending human approval."
            )
        elif "revenue" in q or "income" in q or "profit" in q or "p&l" in q:
            lead = (
                "Q4 financial summary shows $185,000.00 in total revenue ($140,000.00 product sales, "
                "$45,000.00 enterprise services) and $92,000.00 in operating expenses, yielding "
                "$93,000.00 in net income (50.3% operating margin)."
            )
        elif "approval" in q or "po" in q or "purchase" in q:
            lead = (
                "There is 1 pending approval: PO-202612-000101 to Apex Semiconductor Supply for "
                "$17,000.00 (20 x 48-Port Fiber Core Switch). Human authorization is required "
                "before the purchase order can be released for goods receipt."
            )
        else:
            lead = (
                "Here is the authorized ERP summary for your query. All General Ledger postings "
                "are balanced (total debits equal total credits), P2P/O2C workflows are enforced "
                "via atomic database transactions, and pending approvals are tracked in the Governance queue."
            )

        if sources:
            refs = ", ".join(f"[{s.source_type}:{s.title}]" for s in sources[:3])
            return f"{lead}\n\nVerified Sources: {refs}"
        return lead


class OpenAICompatibleProvider:
    name = "openai"

    def __init__(self) -> None:
        self.model = settings.llm_model
        self.api_key = settings.llm_api_key

    async def generate(self, system_prompt: str, user_query: str, sources: list[SourceReference]) -> str:
        if not self.api_key:
            return await DeterministicMockProvider().generate(system_prompt, user_query, sources)
        context_block = "\n".join(f"- [{s.source_type}] {s.title}: {s.snippet}" for s in sources)
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": self.model,
                    "temperature": 0.1,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": f"Context:\n{context_block}\n\nQuestion: {user_query}"},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]


def get_llm_provider() -> LLMProvider:
    if settings.llm_provider.lower() == "openai" and settings.llm_api_key:
        return OpenAICompatibleProvider()
    return DeterministicMockProvider()


def deterministic_embed(text: str, dims: int = 16) -> list[float]:
    """Deterministic unit-norm embedding vector for mock RAG tests & offline demos."""
    digest = hashlib.sha256(text.lower().encode("utf-8")).digest()
    raw = [((digest[i % len(digest)] / 255.0) * 2.0 - 1.0) for i in range(dims)]
    norm = math.sqrt(sum(x * x for x in raw)) or 1.0
    return [x / norm for x in raw]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return max(0.0, min(1.0, (dot / (na * nb) + 1.0) / 2.0))
