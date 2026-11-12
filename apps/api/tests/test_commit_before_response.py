"""A client must never be told "OK" for a change that is not saved yet.

Found by a real-server run: "start practice" answered 200 and the very next request still saw the old state, because the save happened after the
response had gone out. These tests pin the order of events: saved first, then the response starts.
"""
from datetime import date

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker
from starlette.applications import Starlette
from starlette.responses import JSONResponse
from starlette.routing import Route

from app import db as dbmod
from app import security as sec
from app.commit_middleware import CommitBeforeResponse
from app.db import init_db
from app.main import app
from app.models import AcademicYear, Membership, School, User


# ----------------------------------------------------------- the middleware on its own
class FakeSession:
    def __init__(self, events, fail=False):
        self.events, self.fail = events, fail

    def commit(self):
        if self.fail:
            raise RuntimeError("disk full")
        self.events.append("saved")


def build(events, status=200, fail=False):
    async def endpoint(request):
        request.scope["db_sessions"].append(FakeSession(events, fail))
        return JSONResponse({"ok": True}, status_code=status)

    inner = Starlette(routes=[Route("/x", endpoint, methods=["GET", "POST"])])
    inner.add_middleware(CommitBeforeResponse)

    async def watched(scope, receive, send):
        async def send_and_note(message):
            if message["type"] == "http.response.start":
                events.append("response started (%d)" % message["status"])
            await send(message)
        await inner(scope, receive, send_and_note)

    return TestClient(watched, raise_server_exceptions=False)


def test_the_change_is_saved_before_the_response_starts():
    events = []
    assert build(events).get("/x").status_code == 200
    assert events == ["saved", "response started (200)"]


@pytest.mark.parametrize("status", [201, 204, 302])
def test_other_successful_statuses_are_saved_first_too(status):
    events = []
    build(events, status=status).get("/x", follow_redirects=False)
    assert events == ["saved", "response started (%d)" % status]


@pytest.mark.parametrize("status", [400, 401, 403, 404, 409, 422, 500])
def test_error_responses_are_not_committed_early(status):
    events = []
    build(events, status=status).get("/x")
    assert events == ["response started (%d)" % status]            # exactly as before: the dependency decides what to do with the transaction


def test_a_failed_save_gives_an_error_not_a_false_success():
    events = []
    r = build(events, fail=True).get("/x")
    assert r.status_code == 500
    assert events == ["response started (500)"]                    # the 200 never went out


def test_a_request_that_opened_no_session_is_untouched():
    events = []

    async def endpoint(request):
        return JSONResponse({"ok": True})

    inner = Starlette(routes=[Route("/x", endpoint)])
    inner.add_middleware(CommitBeforeResponse)
    assert TestClient(inner).get("/x").json() == {"ok": True}


# ------------------------------------------------------------- the real application
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}


@pytest.fixture()
def real(tmp_path, monkeypatch):
    """The real app on a FILE database, so a second connection only sees what has really been committed."""
    engine = sqlalchemy.create_engine("sqlite:///%s" % (tmp_path / "c.db"), connect_args={"check_same_thread": False})
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    with sessionmaker(engine)() as s:
        s.add(School(school_id=1, name="G", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        u = User(email="a@g.test", name="A", password_hash=sec.hash_password(PW))
        s.add(u)
        s.flush()
        s.add(Membership(school_id=1, user_id=u.user_id, role="school_admin"))
        s.commit()
    client = TestClient(app, raise_server_exceptions=False)
    assert client.post("/api/v1/auth/login", json=dict(email="a@g.test", password=PW)).status_code == 200
    return engine, client


def years(engine):
    with Session(engine) as other:                                # a different connection: it sees committed data only
        return other.scalar(select(func.count()).select_from(AcademicYear))


@pytest.mark.real_auth
def test_a_real_write_is_visible_to_another_connection_when_the_response_arrives(real):
    engine, client = real
    assert years(engine) == 0
    assert client.post("/api/v1/academics/years", json=dict(label="2026-27"), headers=H).status_code == 201
    assert years(engine) == 1


@pytest.mark.real_auth
def test_a_refused_write_changes_nothing(real):
    engine, client = real
    assert client.post("/api/v1/academics/years", json=dict(label="2026-28"), headers=H).status_code == 422
    assert years(engine) == 0


@pytest.mark.real_auth
def test_when_saving_fails_the_client_is_told_so_and_nothing_is_kept(real, monkeypatch):
    engine, client = real

    async def disk_full(fn, *args, **kwargs):
        raise RuntimeError("disk full")

    monkeypatch.setattr("app.commit_middleware.run_in_threadpool", disk_full)        # the save fails at the moment the middleware tries it
    r = client.post("/api/v1/academics/years", json=dict(label="2026-27"), headers=H)
    assert r.status_code == 500                                                      # not a false "201 Created"
    assert years(engine) == 0


@pytest.mark.real_auth
def test_the_real_app_has_saved_the_change_by_the_time_the_response_starts(real):
    """The test that fails without the fix: at the instant the response begins, a second connection already sees the new row."""
    engine, _ = real
    seen = []

    async def watched(scope, receive, send):
        async def note(message):
            if message["type"] == "http.response.start" and scope.get("method") == "POST" and scope["path"].endswith("/academics/years"):
                seen.append((message["status"], years(engine)))
            await send(message)
        await app(scope, receive, note)

    watcher = TestClient(watched)
    assert watcher.post("/api/v1/auth/login", json=dict(email="a@g.test", password=PW)).status_code == 200
    assert watcher.post("/api/v1/academics/years", json=dict(label="2027-28"), headers=H).status_code == 201
    assert seen == [(201, 1)], "the response started before the change was saved: %s" % seen
