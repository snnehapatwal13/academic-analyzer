"""M9: in-app notifications — list, mark-read, mark-all-read; hook from marks publish and student request."""
from datetime import date

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import (
    Class, Enrolment, Membership, Notification, School, Student, Subject, User,
)
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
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
        s.add(School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        for email, role in (
            ("admin@g.test", "school_admin"),
            ("teacher@g.test", "teacher"),
            ("student@g.test", "student"),
        ):
            u = User(email=email, name=email.split("@")[0], password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=1, user_id=u.user_id, role=role))
        clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        s.commit()
    yield Session


def _client(email: str) -> TestClient:
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


def _seed_notif(session_maker, user_id: int, count: int = 3, read: bool = False):
    with session_maker() as s:
        for i in range(count):
            s.add(Notification(
                school_id=1, user_id=user_id, kind="test", title=f"Notif {i}",
                body="body", read=read,
            ))
        s.commit()


# ------------------------------------------------------------------ list
def test_list_notifications_empty(env):
    c = _client("teacher@g.test")
    r = c.get("/api/v1/notifications", headers=H)
    assert r.status_code == 200
    d = r.json()
    assert d["total"] == 0
    assert d["unread"] == 0
    assert d["items"] == []


def test_list_notifications_returns_own_only(env):
    with env() as s:
        teacher = s.execute(
            sqlalchemy.text("SELECT u.user_id FROM \"user\" u JOIN membership m ON u.user_id=m.user_id WHERE u.email='teacher@g.test'")
        ).first()
        admin = s.execute(
            sqlalchemy.text("SELECT u.user_id FROM \"user\" u JOIN membership m ON u.user_id=m.user_id WHERE u.email='admin@g.test'")
        ).first()
    _seed_notif(env, teacher[0], 2)
    _seed_notif(env, admin[0], 1)

    c = _client("teacher@g.test")
    r = c.get("/api/v1/notifications", headers=H)
    assert r.status_code == 200
    d = r.json()
    assert d["total"] == 2
    assert d["unread"] == 2


def test_list_unread_only_filter(env):
    with env() as s:
        uid = s.execute(
            sqlalchemy.text("SELECT u.user_id FROM \"user\" u WHERE u.email='teacher@g.test'")
        ).scalar()
    _seed_notif(env, uid, 2, read=False)
    _seed_notif(env, uid, 1, read=True)

    c = _client("teacher@g.test")
    r = c.get("/api/v1/notifications?unread_only=true", headers=H)
    assert r.status_code == 200
    assert r.json()["total"] == 2


# ------------------------------------------------------------------ mark read
def test_mark_single_read(env):
    with env() as s:
        uid = s.execute(sqlalchemy.text("SELECT user_id FROM \"user\" WHERE email='teacher@g.test'")).scalar()
    _seed_notif(env, uid, 1)

    c = _client("teacher@g.test")
    items = c.get("/api/v1/notifications", headers=H).json()["items"]
    nid = items[0]["id"]

    r = c.patch(f"/api/v1/notifications/{nid}/read", headers=H)
    assert r.status_code == 200

    refreshed = c.get("/api/v1/notifications", headers=H).json()
    assert refreshed["unread"] == 0


def test_mark_other_users_notification_forbidden(env):
    with env() as s:
        admin_id = s.execute(sqlalchemy.text("SELECT user_id FROM \"user\" WHERE email='admin@g.test'")).scalar()
    _seed_notif(env, admin_id, 1)

    # teacher tries to mark admin's notification
    with env() as s:
        nid = s.execute(sqlalchemy.text("SELECT notification_id FROM notification WHERE user_id=:uid"), {"uid": admin_id}).scalar()

    c = _client("teacher@g.test")
    r = c.patch(f"/api/v1/notifications/{nid}/read", headers=H)
    assert r.status_code == 404


# ------------------------------------------------------------------ mark all read
def test_mark_all_read(env):
    with env() as s:
        uid = s.execute(sqlalchemy.text("SELECT user_id FROM \"user\" WHERE email='teacher@g.test'")).scalar()
    _seed_notif(env, uid, 5)

    c = _client("teacher@g.test")
    assert c.get("/api/v1/notifications", headers=H).json()["unread"] == 5

    r = c.post("/api/v1/notifications/read-all", headers=H)
    assert r.status_code == 200

    assert c.get("/api/v1/notifications", headers=H).json()["unread"] == 0


# ------------------------------------------------------------------ pagination
def test_pagination(env):
    with env() as s:
        uid = s.execute(sqlalchemy.text("SELECT user_id FROM \"user\" WHERE email='teacher@g.test'")).scalar()
    _seed_notif(env, uid, 15)

    c = _client("teacher@g.test")
    r = c.get("/api/v1/notifications?page=1&page_size=5", headers=H)
    assert r.status_code == 200
    d = r.json()
    assert len(d["items"]) == 5
    assert d["total"] == 15
