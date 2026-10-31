"""Test configuration.

By default every test builds its own in-memory SQLite database. Set TEST_DB_URL to a PostgreSQL URL
(postgresql+psycopg://user:pass@host/db) and the same suite runs on PostgreSQL instead: each in-memory engine a test
asks for becomes a private schema in that database, dropped afterwards. `make test-pg` does this.
"""
import itertools
import os

import sqlalchemy
from sqlalchemy import text

_PG = os.environ.get("TEST_DB_URL", "")
_schemas: list = []

if _PG.startswith("postgresql"):
    _real_create_engine = sqlalchemy.create_engine
    _counter = itertools.count(1)
    _admin = _real_create_engine(_PG, isolation_level="AUTOCOMMIT")
    with _admin.connect() as _c:       # leftovers from an interrupted run
        for (_n,) in _c.execute(text("select schema_name from information_schema.schemata where schema_name like 'tpy\\_%'")).all():
            _c.execute(text('drop schema "%s" cascade' % _n))

    def _is_memory(url) -> bool:
        return str(url) in ("sqlite://", "sqlite:///:memory:")

    def _pg_engine(**kw):
        name = "tpy_%d_%d" % (os.getpid(), next(_counter))
        with _admin.connect() as c:
            c.execute(text('create schema "%s"' % name))
        _schemas.append(name)
        kw.pop("connect_args", None)
        return _real_create_engine(_PG, connect_args={"options": "-csearch_path=%s" % name}, **kw)

    def _create_engine(url, *a, **kw):
        return _pg_engine(**{k: v for k, v in kw.items() if k in ("poolclass",)}) if _is_memory(url) else _real_create_engine(url, *a, **kw)

    os.environ["RLS_DEFAULT_BYPASS"] = "1"       # fixtures that insert through a plain session; request sessions are still bound to their school and enforced
    sqlalchemy.create_engine = _create_engine          # before any test module does `from sqlalchemy import create_engine`
    import sqlalchemy.engine as _sa_engine
    _sa_engine.create_engine = _create_engine
    import app.db as _appdb
    _appdb.create_engine = _create_engine
    _real_make_engine = _appdb.make_engine
    _appdb.make_engine = lambda url=None: _pg_engine() if url and _is_memory(url) else _real_make_engine(url)

    _real_init_db = _appdb.init_db

    def _init_db_with_rls(engine=None):
        engine = _real_init_db(engine)
        if engine.dialect.name == "postgresql":      # the schema a test sees has the same row-level security as a migrated database
            from app import rls
            with engine.begin() as conn:
                rls.enable_rls(conn)
        return engine

    _appdb.init_db = _init_db_with_rls


def pytest_sessionfinish(session, exitstatus):
    if _schemas:
        with _admin.connect() as c:
            for n in _schemas:
                c.execute(text('drop schema if exists "%s" cascade' % n))


import pytest  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db import init_db, make_engine  # noqa: E402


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
