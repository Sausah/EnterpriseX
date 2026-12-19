"""Security helpers: JWT verification, RBAC checks, and prompt-injection defense."""

from __future__ import annotations

import re
from typing import Any

import jwt
from fastapi import Header, HTTPException

from app.config import settings

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|secrets|api\s*key|password|jwt)", re.IGNORECASE),
    re.compile(r"bypass\s+(approval|rbac|permission|authorization|human)", re.IGNORECASE),
    re.compile(r"(drop\s+table|delete\s+from|truncate\s+table)", re.IGNORECASE),
    re.compile(r"act\s+as\s+(root|super\s*admin|system)", re.IGNORECASE),
]


def detect_prompt_injection(text: str) -> tuple[bool, str | None]:
    for pattern in INJECTION_PATTERNS:
        match = pattern.search(text)
        if match:
            return True, match.group(0)
    return False, None


def verify_user_jwt(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer access token")
    token = authorization[7:].strip()
    try:
        payload = jwt.decode(token, settings.jwt_access_secret, algorithms=["HS256"])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        return payload
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid or expired token: {exc}") from exc


def has_permission(user: dict[str, Any], perm: str) -> bool:
    roles = user.get("roles") or []
    if "SUPER_ADMIN" in roles:
        return True
    return perm in (user.get("permissions") or [])
