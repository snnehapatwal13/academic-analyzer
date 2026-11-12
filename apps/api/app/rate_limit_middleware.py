"""Simple in-memory rate limiter for auth routes (login, forgot-password).
Uses a sliding window counter per (IP, route). Not suitable for multi-process deployments
without a shared store; for production, replace with Redis + slowapi."""
from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from typing import Deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

# Routes to rate-limit: (method, path_prefix)
_LIMITED = {
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/forgot-password"),
    ("POST", "/auth/login"),
    ("POST", "/auth/forgot-password"),
}
_WINDOW = 60      # seconds
_MAX_HITS = 10    # per window per IP


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app):
        super().__init__(app)
        self._hits: dict[str, Deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        # Skip rate limiting in test environments (header-stub mode or test client IP)
        ip = request.client.host if request.client else "unknown"
        if os.getenv("AUTH_ALLOW_HEADER_STUB") or ip in ("testclient", "127.0.0.1", "::1"):
            return await call_next(request)
        key = (request.method, request.url.path)
        if key in _LIMITED:
            bucket = self._hits[f"{ip}:{key}"]
            now = time.time()
            while bucket and now - bucket[0] > _WINDOW:
                bucket.popleft()
            if len(bucket) >= _MAX_HITS:
                return JSONResponse({"detail": "Too many requests. Try again in a minute."}, status_code=429,
                                    headers={"Retry-After": str(_WINDOW)})
            bucket.append(now)
        return await call_next(request)
