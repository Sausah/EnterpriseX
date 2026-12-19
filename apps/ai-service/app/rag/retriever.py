"""Permission-scoped RAG retriever with hybrid lexical + embedding scoring."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.llm.provider import cosine_similarity, deterministic_embed
from app.schemas import SourceReference
from app.security import has_permission


@dataclass(frozen=True)
class KnowledgeDoc:
    id: str
    source_type: str
    title: str
    content: str
    required_permission: str


CORPUS: list[KnowledgeDoc] = [
    KnowledgeDoc(
        id="doc-gl-summary",
        source_type="GENERAL_LEDGER",
        title="Q4 Balanced Journal Summary",
        content=(
            "Opening capital $650,000. Q4 revenue $185,000 (product sales $140,000, services $45,000). "
            "Operating expenses $92,000 (cloud $18,000, payroll $74,000). Cash operating balance $468,000. "
            "Accounts Receivable $75,000. Accounts Payable $30,000. Total debits equal total credits."
        ),
        required_permission="journal:read",
    ),
    KnowledgeDoc(
        id="doc-po-101",
        source_type="PURCHASE_ORDER",
        title="PO-202612-000101 (Pending Approval)",
        content=(
            "Purchase order to Apex Semiconductor Supply for 20 units of NET-SWT-48 "
            "(48-Port Fiber Core Switch) at $850/unit totaling $17,000.00. Status: PENDING_APPROVAL."
        ),
        required_permission="procurement:read",
    ),
    KnowledgeDoc(
        id="doc-inv-ny",
        source_type="INVENTORY",
        title="Low Stock Alert — WH-NY-01",
        content=(
            "SKU NET-SWT-48 (48-Port Fiber Core Switch) in NY East Fulfillment Hub (WH-NY-01) "
            "has 6 units on hand, below reorder point of 10 units. Recommended replenishment: 20 units."
        ),
        required_permission="inventory:read",
    ),
    KnowledgeDoc(
        id="doc-ar-201",
        source_type="INVOICE",
        title="SINV-202612-000201 (Open AR)",
        content=(
            "Sales invoice SINV-202612-000201 issued to Orion Enterprise Systems for $75,000.00 "
            "for 10 Enterprise Blade Server X4 units. Status: POSTED, unpaid balance $75,000.00."
        ),
        required_permission="invoice:read",
    ),
    KnowledgeDoc(
        id="doc-policy-hitl",
        source_type="POLICY",
        title="ERP Governance & AI Approval Policy",
        content=(
            "All consequential AI agent actions including purchase order creation, invoice posting, "
            "journal entry posting, and payment release require explicit human approval before execution."
        ),
        required_permission="ai:use",
    ),
]


def retrieve_authorized_sources(
    query: str, user: dict[str, Any], limit: int = 4
) -> list[SourceReference]:
    q_terms = {t for t in query.lower().split() if len(t) > 2}
    q_emb = deterministic_embed(query)

    scored: list[SourceReference] = []
    for doc in CORPUS:
        if not has_permission(user, doc.required_permission):
            continue
        haystack = f"{doc.title} {doc.content}".lower()
        lexical_hits = sum(1 for t in q_terms if t in haystack)
        lexical_score = min(1.0, lexical_hits / max(len(q_terms), 1))
        vec_score = cosine_similarity(q_emb, deterministic_embed(doc.content))
        combined = round(min(1.0, 0.7 * lexical_score + 0.3 * vec_score), 3)
        scored.append(
            SourceReference(
                id=doc.id,
                source_type=doc.source_type,
                title=doc.title,
                snippet=doc.content,
                score=combined,
            )
        )

    scored.sort(key=lambda s: s.score, reverse=True)
    return scored[:limit]
