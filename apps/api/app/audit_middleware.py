"""Writes one audit row for every state-changing request: who (from the token), what, where and the result.
Sign-in events are audited by the auth service itself. Request bodies are never stored (they can hold passwords)."""
from __future__ import annotations

import logging

from starlette.background import BackgroundTask, BackgroundTasks
from starlette.middleware.base import BaseHTTPMiddleware
from sqlalchemy.orm import Session

from app import security as sec
from app.db import get_engine
from app.models import AuditLog

log = logging.getLogger("audit")
INLINE = False          # tests set this: their in-memory database is ONE connection that a background thread must not share
SKIP = ("/api/v1/auth/", "/auth/")          # the auth service writes richer rows for these


def _write(school_id, user_id, actor, action, status) -> None:
    try:
        with Session(get_engine()) as s:
            s.add(AuditLog(school_id=school_id, user_id=user_id, actor=actor, action=action, status=status))
            s.commit()
    except Exception:                   # auditing must never break anything
        log.exception("could not write audit row")


class AuditMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        if request.method in ("POST", "PUT", "PATCH", "DELETE") and not request.url.path.startswith(SKIP):
            try:
                h = request.headers.get("authorization", "")
                token = h[7:] if h.lower().startswith("bearer ") else request.cookies.get("access_token")
                claims = sec.read_access_token(token) if token else None
                # Written AFTER the response has gone out, as a background task. Writing here would wait for the request's own database
                # commit, which only happens once this method has returned the response: with a file-based SQLite database that is a
                # deadlock that lasts until the 5 s lock timeout (every write request took 5 s and lost its audit row).
                args = ((claims or {}).get("sid"), int(claims["sub"]) if claims else None, request.headers.get("x-user") if not claims else None,
                        "%s %s" % (request.method, request.url.path), response.status_code)
                if INLINE:
                    _write(*args)
                    return response
                tasks = BackgroundTasks()
                if response.background is not None:
                    tasks.tasks.append(response.background)
                tasks.add_task(_write, *args)
                response.background = tasks
            except Exception:           # auditing must never break the request
                log.exception("could not prepare audit row")
        return response
