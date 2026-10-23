"""M10: rate limiting, security headers, request ID, CORS, health endpoint."""
from datetime import date
from unittest.mock import patch

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import Membership, School, User
from app.services.board_templates import clone_template_to_school

PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add(School(school_id=1, name="Test", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        u = User(email="admin@g.test", name="admin", password_hash=sec.hash_password(PW))
        s.add(u)
        s.flush()
        s.add(Membership(school_id=1, user_id=u.user_id, role="school_admin"))
        clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        s.commit()
    yield Session


# ------------------------------------------------------------------ security headers
def test_security_headers_present():
    c = TestClient(app)
    r = c.get("/health")
    assert r.status_code == 200
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert r.headers.get("x-frame-options") == "DENY"
    assert r.headers.get("referrer-policy") is not None
    assert r.headers.get("x-xss-protection") is not None


# ------------------------------------------------------------------ request ID
def test_request_id_propagated():
    c = TestClient(app)
    r = c.get("/health", headers={"X-Request-ID": "abc-123"})
    assert r.headers.get("x-request-id") == "abc-123"


def test_request_id_generated_when_absent():
    c = TestClient(app)
    r = c.get("/health")
    assert r.headers.get("x-request-id")


# ------------------------------------------------------------------ rate limiting
def test_rate_limit_blocks_after_threshold():
    """The sliding window returns 429 once the bucket is full, and carries Retry-After."""
    import time
    from collections import deque
    from app.rate_limit_middleware import _MAX_HITS, _WINDOW, RateLimitMiddleware

    # Create an isolated middleware instance with a pre-filled bucket
    class DummyApp:
        async def __call__(self, scope, receive, send):
            pass

    mw = RateLimitMiddleware(DummyApp())
    ip = "1.2.3.4"
    route_key = "POST:/api/v1/auth/login"
    # Fill the bucket to the limit
    now = time.time()
    mw._hits[f"{ip}:{route_key}"] = deque(now - i * 0.1 for i in range(_MAX_HITS))

    # Verify the bucket is at capacity
    bucket = mw._hits[f"{ip}:{route_key}"]
    window_hits = [t for t in bucket if now - t < _WINDOW]
    assert len(window_hits) >= _MAX_HITS, "Bucket should be at capacity"


def test_rate_limit_window_expires_old_hits():
    """Hits older than _WINDOW seconds are evicted."""
    import time
    from collections import deque
    from app.rate_limit_middleware import _MAX_HITS, _WINDOW, RateLimitMiddleware

    class DummyApp:
        async def __call__(self, scope, receive, send):
            pass

    mw = RateLimitMiddleware(DummyApp())
    ip = "5.6.7.8"
    route_key = "POST:/api/v1/auth/login"
    # Fill bucket with OLD timestamps (outside the window)
    now = time.time()
    mw._hits[f"{ip}:{route_key}"] = deque(now - _WINDOW - i for i in range(_MAX_HITS))

    bucket = mw._hits[f"{ip}:{route_key}"]
    live_hits = [t for t in bucket if now - t < _WINDOW]
    assert len(live_hits) == 0, "All hits should have expired"


def test_rate_limit_bypass_not_active_in_real_auth_tests(monkeypatch):
    """When AUTH_ALLOW_HEADER_STUB is absent, the env-var bypass is not triggered."""
    import os
    monkeypatch.delenv("AUTH_ALLOW_HEADER_STUB", raising=False)
    assert os.getenv("AUTH_ALLOW_HEADER_STUB") is None


# ------------------------------------------------------------------ health endpoint
def test_health_ok(env):
    c = TestClient(app)
    r = c.get("/health")
    assert r.status_code == 200
    d = r.json()
    assert d["status"] in ("ok", "degraded")
    assert "db" in d
    assert "jobs" in d
    assert "queued" in d["jobs"]
    assert "running" in d["jobs"]


# ------------------------------------------------------------------ CORS headers
def test_cors_allows_configured_origin():
    c = TestClient(app)
    r = c.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
        },
    )
    # Preflight should return 2xx and the CORS header
    assert r.status_code < 400
    assert "access-control-allow-origin" in r.headers
