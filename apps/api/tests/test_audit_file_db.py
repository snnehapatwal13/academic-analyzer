"""The audit middleware must not stall write requests on a file-based SQLite database (found by running the real app: every write took 5 s)."""
import time
from datetime import date

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import AuditLog, Membership, School, User

pytestmark = pytest.mark.real_auth


def test_write_request_is_fast_and_audited_on_a_file_database(tmp_path, monkeypatch):
    from app import audit_middleware
    monkeypatch.setattr(audit_middleware, "INLINE", False)          # the production path: a background write
    engine = sqlalchemy.create_engine("sqlite:///%s" % (tmp_path / "audit.db"), connect_args={"check_same_thread": False})
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add(School(school_id=1, name="G", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        u = User(email="a@g.test", name="A", password_hash=sec.hash_password("correct-horse-battery"))
        s.add(u)
        s.flush()
        s.add(Membership(school_id=1, user_id=u.user_id, role="school_admin"))
        s.commit()
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email="a@g.test", password="correct-horse-battery")).status_code == 200
    t0 = time.time()
    r = c.post("/api/v1/academics/years", json=dict(label="2026-27"), headers={"X-Requested-With": "fetch"})
    assert r.status_code == 201
    assert time.time() - t0 < 2.5                      # was 5.3 s (the SQLite lock timeout) before the fix
    with Session() as s:
        row = s.scalar(select(AuditLog).where(AuditLog.action == "POST /api/v1/academics/years"))
        assert row is not None and row.status == 201 and row.school_id == 1 and row.user_id is not None
