"""Writes one audit row for every state-changing request: who (from the token), what, where and the result.
Sign-in events are audited by the auth service itself. Request bodies are never stored (they can hold passwords)."""
from __future__ import annotations

import logging

from starlette.middleware.base import BaseHTTPMiddleware
from sqlalchemy.orm import Session

from app import security as sec
from app.db import get_engine
from app.models import AuditLog

log = logging.getLogger("audit")
SKIP = ("/api/v1/auth/", "/auth/")          # the auth service writes richer rows for these


class AuditMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        if request.method in ("POST", "PUT", "PATCH", "DELETE") and not request.url.path.startswith(SKIP):
            try:
                h = request.headers.get("authorization", "")
                token = h[7:] if h.lower().startswith("bearer ") else request.cookies.get("access_token")
                claims = sec.read_access_token(token) if token else None
                with Session(get_engine()) as s:
                    s.add(AuditLog(school_id=(claims or {}).get("sid"), user_id=int(claims["sub"]) if claims else None,
                                   actor=request.headers.get("x-user") if not claims else None, action="%s %s" % (request.method, request.url.path),
                                   status=response.status_code))
                    s.commit()
            except Exception:           # auditing must never break the request
                log.exception("could not write audit row")
        return response
