"""M2 step 1: the platform owner creates schools. Real tokens, in-memory database."""
from datetime import date

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import AnalyticsConfig, AssessmentType, AuditLog, Class, Invitation, Membership, School, Subject, Topic, User
from app.services import mailer

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
BODY = dict(name="Riverdale Public School", board="CBSE", academic_year_start="2026-04-01", admin_name="Meera Nair", admin_email="Meera@Riverdale.test")


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    mailer.OUTBOX.clear()
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add(School(school_id=1, name="Greenfield School", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        s.add(User(email="owner@x.test", name="Owner", password_hash=sec.hash_password(PW), is_super_admin=True))
        a = User(email="admin@greenfield.test", name="Admin", password_hash=sec.hash_password(PW))
        s.add(a)
        s.flush()
        s.add(Membership(school_id=1, user_id=a.user_id, role="school_admin"))
        if s.get_bind().dialect.name == "postgresql":      # an explicit id leaves the id counter behind; real schools never get one
            s.execute(sqlalchemy.text("select setval(pg_get_serial_sequence('school', 'school_id'), (select max(school_id) from school))"))
        s.commit()
    yield TestClient(app), Session


def login(client, email):
    r = client.post("/api/v1/auth/login", json=dict(email=email, password=PW))
    assert r.status_code == 200, r.text
    return client


def test_owner_creates_school_with_template_and_invites_admin(env):
    client, Session = env
    login(client, "owner@x.test")
    r = client.post("/api/v1/platform/schools", json=BODY, headers=H)
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["academic_year"] == "2026-27" and out["classes_created"] == 2 and out["admin_invited"] == "meera@riverdale.test"
    sid = out["id"]
    with Session() as s:
        assert s.scalar(select(func.count()).select_from(Class).where(Class.school_id == sid)) == 2          # CBSE has Class 9 and Class 10
        assert s.scalar(select(func.count()).select_from(Subject).where(Subject.school_id == sid)) == 8
        assert s.scalar(select(func.count()).select_from(Topic).where(Topic.school_id == sid)) > 0
        assert s.scalar(select(func.count()).select_from(AssessmentType).where(AssessmentType.school_id == sid)) > 0
        assert s.scalar(select(func.count()).select_from(AnalyticsConfig).where(AnalyticsConfig.school_id == sid)) == 1   # config v1
        inv = s.scalar(select(Invitation).where(Invitation.school_id == sid))
        assert inv.role == "school_admin" and inv.email == "meera@riverdale.test"
        assert s.scalar(select(AuditLog).where(AuditLog.action == "school.created", AuditLog.school_id == sid)) is not None
    assert len(mailer.OUTBOX) == 1 and "/invite/" in mailer.OUTBOX[0].body and mailer.OUTBOX[0].to == "meera@riverdale.test"


def test_the_invited_admin_can_accept_and_lands_in_the_new_school(env):
    client, _ = env
    login(client, "owner@x.test")
    client.post("/api/v1/platform/schools", json=BODY, headers=H)
    token = mailer.OUTBOX[0].body.split("/invite/")[1].split()[0]
    fresh = TestClient(app)
    r = fresh.post("/api/v1/auth/accept-invitation", json=dict(token=token, password="a-good-long-password"))
    assert r.status_code == 200 and r.json()["role"] == "school_admin" and r.json()["school"] == "Riverdale Public School"


def test_other_boards_get_their_own_template(env):
    client, Session = env
    login(client, "owner@x.test")
    r = client.post("/api/v1/platform/schools", json=dict(BODY, name="St Mary", board="icse"), headers=H)
    assert r.status_code == 201 and r.json()["board"] == "ICSE" and r.json()["classes_created"] == 1


@pytest.mark.parametrize("patch,status", [(dict(board="NOPE"), 422), (dict(admin_email="not-an-email"), 422), (dict(name="greenfield school"), 409), (dict(name="   "), 422)])
def test_bad_input_is_refused_and_nothing_is_left_behind(env, patch, status):
    client, Session = env
    login(client, "owner@x.test")
    r = client.post("/api/v1/platform/schools", json=dict(BODY, **patch), headers=H)
    assert r.status_code == status, r.text
    with Session() as s:
        assert s.scalar(select(func.count()).select_from(School)) == 1                 # only Greenfield
        assert s.scalar(select(func.count()).select_from(Subject)) == 0
    assert mailer.OUTBOX == []


def test_only_the_platform_owner_may_use_it(env):
    client, _ = env
    assert client.get("/api/v1/platform/schools").status_code == 401                   # signed out
    login(client, "admin@greenfield.test")
    assert client.get("/api/v1/platform/schools").status_code == 403                   # a school admin is not a platform owner
    assert client.post("/api/v1/platform/schools", json=BODY, headers=H).status_code == 403
    assert client.get("/api/v1/platform/boards").status_code == 403


def test_list_search_and_paging(env):
    client, _ = env
    login(client, "owner@x.test")
    for n in ("Alpha School", "Beta School", "Gamma Academy"):
        assert client.post("/api/v1/platform/schools", json=dict(BODY, name=n, admin_email=n.split()[0].lower() + "@x.test"), headers=H).status_code == 201
    r = client.get("/api/v1/platform/schools?page_size=2&page=2").json()
    assert r["total"] == 4 and len(r["items"]) == 2
    r = client.get("/api/v1/platform/schools?q=school").json()
    assert {i["name"] for i in r["items"]} == {"Greenfield School", "Alpha School", "Beta School"}
    alpha = next(i for i in client.get("/api/v1/platform/schools?q=alpha").json()["items"])
    assert alpha["classes"] == 2 and alpha["subjects"] == 8 and alpha["admins"] == 0      # invitation not accepted yet


def test_boards_lists_templates(env):
    client, _ = env
    login(client, "owner@x.test")
    b = {x["board"]: x["grades"] for x in client.get("/api/v1/platform/boards").json()}
    assert b["CBSE"] == [9, 10] and b["ICSE"] == [10]
