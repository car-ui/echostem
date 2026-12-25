"""Security helpers: admin-token guard, per-IP sliding-window rate limiter, and daily LLM call cap."""
from __future__ import annotations

import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

from fastapi import Header, HTTPException, Request

from app.config import settings


_LOCK = threading.Lock()
_BUCKETS: dict[tuple[str, str], deque[float]] = defaultdict(deque)
_DAILY_LLM_DAY = ""
_DAILY_LLM_COUNT = 0


def reset_rate_limits() -> None:
    """Clear in-memory rate-limit counters (used by automated tests)."""
    global _DAILY_LLM_DAY, _DAILY_LLM_COUNT
    with _LOCK:
        _BUCKETS.clear()
        _DAILY_LLM_DAY = ""
        _DAILY_LLM_COUNT = 0


_PLACEHOLDER_TOKENS = {
    "change-me-to-a-strong-random-token",
    "changeme",
    "admin",
    "secret",
    "test",
    "password",
}


def require_admin_token(x_admin_token: str | None = Header(default=None)) -> None:
    """Require a configured, non-placeholder X-Admin-Token header for mutating admin endpoints."""
    tok = settings.admin_token.strip()
    if (
        not tok
        or len(tok) < 8
        or tok.lower() in _PLACEHOLDER_TOKENS
        or not x_admin_token
        or not secrets.compare_digest(x_admin_token, tok)
    ):
        raise HTTPException(
            status_code=403,
            detail="Valid non-placeholder ADMIN_TOKEN required for this write operation.",
        )


def check_rate_limit(request: Request, bucket: str, max_requests: int, window_seconds: int = 60) -> None:
    """Thread-safe sliding-window rate limit scoped by IP+Session-ID with an IP-level ceiling so header rotation cannot bypass limits."""
    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    session_id = (request.headers.get("x-session-id") or "").strip()[:32]
    actor = f"{client_ip}:{session_id}" if session_id else client_ip
    now = time.monotonic()
    cutoff = now - window_seconds
    checks = [(bucket, actor, max_requests)]
    if session_id:
        checks.append((f"{bucket}:ip", client_ip, max(max_requests * 6, 40)))
    with _LOCK:
        # Opportunistically prune empty/expired buckets to prevent unbounded growth
        if len(_BUCKETS) > 1000:
            stale = [k for k, v in _BUCKETS.items() if not v or v[-1] <= cutoff]
            for k in stale:
                del _BUCKETS[k]
        for b_name, b_actor, limit in checks:
            key = (b_name, b_actor)
            dq = _BUCKETS[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                raise HTTPException(
                    status_code=429,
                    detail=f"Rate limit exceeded for {bucket} ({limit} requests / {window_seconds}s). Please wait and retry.",
                )
        for b_name, b_actor, _ in checks:
            _BUCKETS[(b_name, b_actor)].append(now)


def check_daily_llm_cap() -> None:
    """Enforce a configurable daily cap on live LLM calls (UTC day)."""
    global _DAILY_LLM_DAY, _DAILY_LLM_COUNT
    cap = settings.daily_llm_call_cap
    if cap <= 0:
        return
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    with _LOCK:
        if _DAILY_LLM_DAY != today:
            _DAILY_LLM_DAY = today
            _DAILY_LLM_COUNT = 0
        if _DAILY_LLM_COUNT >= cap:
            raise HTTPException(
                status_code=429,
                detail=f"Daily LLM call cap reached ({cap} calls/day).",
            )
        _DAILY_LLM_COUNT += 1
