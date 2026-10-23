import pytest
from sqlalchemy.orm import Session

from app.db import init_db, make_engine


@pytest.fixture()
def session():
    engine = init_db(make_engine("sqlite://"))
    with Session(engine) as s:
        yield s


def pytest_configure(config):
    config.addinivalue_line("markers", "real_auth: run with real token authentication (the header stub is off)")


@pytest.fixture(autouse=True)
def _header_stub(request, monkeypatch):
    """The v1 tests authenticate with X-Role headers; tests marked real_auth (or living in test_auth*.py) use real tokens."""
    if request.node.get_closest_marker("real_auth") or "test_auth" in request.node.nodeid:
        monkeypatch.delenv("AUTH_ALLOW_HEADER_STUB", raising=False)
    else:
        monkeypatch.setenv("AUTH_ALLOW_HEADER_STUB", "1")
    monkeypatch.setenv("JWT_SECRET", "test-secret-" + "x" * 40)


@pytest.fixture(autouse=True)
def _inline_jobs():
    """Recompute jobs run inline in tests. A background thread sharing the in-memory SQLite test database can crash the interpreter."""
    from app.services.jobs import JobRunner, set_runner
    set_runner(JobRunner(synchronous=True))
    yield
    set_runner(None)


@pytest.fixture(autouse=True)
def _inline_audit(monkeypatch):
    """Audit rows are written inline in tests (see audit_middleware.INLINE)."""
    from app import audit_middleware
    monkeypatch.setattr(audit_middleware, "INLINE", True)


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    """Clear the in-memory rate-limit buckets between tests so login calls never bleed over."""
    from app.main import app as _app
    from app.rate_limit_middleware import RateLimitMiddleware
    # Walk the middleware stack to find the RateLimitMiddleware instance
    node = getattr(_app, "middleware_stack", None)
    while node is not None:
        if isinstance(node, RateLimitMiddleware):
            node._hits.clear()
            break
        node = getattr(node, "app", None)
    yield
