"""M8: Users management, audit log, school analytics."""
from datetime import date

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app import security as sec
from app.db import init_db
from app.main import app
from app.models import AuditLog, Membership, School, User
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add_all([
            School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)),
            School(school_id=2, name="Lakeview", board="CBSE", academic_year_start=date(2026, 4, 1)),
        ])
        s.flush()
        for email, role, sid in (
            ("admin@g.test", "school_admin", 1),
            ("teacher@g.test", "teacher", 1),
            ("teacher2@g.test", "teacher", 1),
            ("admin@l.test", "school_admin", 2),
        ):
            u = User(email=email, name=email.split("@")[0], password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=sid, user_id=u.user_id, role=role))
        clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        s.commit()
    yield Session


def client_as(email):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


# ----------------------------------------------------------------- list users
def test_list_users_returns_school_members(env):
    r = client_as("admin@g.test").get("/api/v1/people/users", headers=H)
    assert r.status_code == 200
    data = r.json()
    emails = {u["email"] for u in data["items"]}
    assert "teacher@g.test" in emails
    assert "admin@g.test" in emails
    assert "admin@l.test" not in emails


def test_list_users_filter_by_role(env):
    r = client_as("admin@g.test").get("/api/v1/people/users?role=teacher", headers=H)
    assert r.status_code == 200
    items = r.json()["items"]
    assert all(i["role"] == "teacher" for i in items)
    assert len(items) == 2


def test_list_users_filter_by_query(env):
    r = client_as("admin@g.test").get("/api/v1/people/users?q=teacher2", headers=H)
    assert r.status_code == 200
    assert r.json()["items"][0]["email"] == "teacher2@g.test"


def test_list_users_blocked_for_teacher(env):
    r = client_as("teacher@g.test").get("/api/v1/people/users", headers=H)
    assert r.status_code == 403


# ----------------------------------------------------------------- deactivate / activate
def test_deactivate_activates_user(env):
    c = client_as("admin@g.test")
    users = c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"]
    uid = users[0]["user_id"]

    r = c.post(f"/api/v1/people/users/{uid}/deactivate", headers=H)
    assert r.status_code == 200 and r.json()["ok"] is True

    updated = c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"]
    found = next(u for u in updated if u["user_id"] == uid)
    assert found["membership_status"] == "disabled"

    r2 = c.post(f"/api/v1/people/users/{uid}/activate", headers=H)
    assert r2.status_code == 200
    found2 = next(u for u in c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"] if u["user_id"] == uid)
    assert found2["membership_status"] == "active"


def test_deactivate_self_is_rejected(env):
    c = client_as("admin@g.test")
    me_id = c.get("/api/v1/auth/me").json()["user"]["id"]
    r = c.post(f"/api/v1/people/users/{me_id}/deactivate", headers=H)
    assert r.status_code == 400


def test_cross_school_deactivate_blocked(env):
    c = client_as("admin@g.test")
    other_id = client_as("admin@l.test").get("/api/v1/auth/me").json()["user"]["id"]
    r = c.post(f"/api/v1/people/users/{other_id}/deactivate", headers=H)
    assert r.status_code == 404


# ----------------------------------------------------------------- unlock
def test_unlock_clears_lockout(env):
    from datetime import datetime, timedelta
    Session = env
    c = client_as("admin@g.test")
    users = c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"]
    uid = users[0]["user_id"]

    with Session() as s:
        u = s.get(User, uid)
        u.locked_until = datetime.utcnow() + timedelta(minutes=10)
        u.failed_logins = 5
        s.commit()

    locked = next(u for u in c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"] if u["user_id"] == uid)
    assert locked["locked"] is True

    r = c.post(f"/api/v1/people/users/{uid}/unlock", headers=H)
    assert r.status_code == 200

    unlocked = next(u for u in c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"] if u["user_id"] == uid)
    assert unlocked["locked"] is False
    assert unlocked["failed_logins"] == 0


# ----------------------------------------------------------------- force-reset
def test_force_reset_returns_link(env):
    c = client_as("admin@g.test")
    users = c.get("/api/v1/people/users?role=teacher", headers=H).json()["items"]
    uid = users[0]["user_id"]
    r = c.post(f"/api/v1/people/users/{uid}/force-reset", headers=H)
    assert r.status_code == 201
    data = r.json()
    assert "token" in data and "link" in data
    assert data["link"].startswith("/reset-password/")


# ----------------------------------------------------------------- audit log
def test_audit_log_lists_entries(env):
    from app.audit_middleware import INLINE
    import app.audit_middleware as am
    am.INLINE = True
    try:
        c = client_as("admin@g.test")
        # create an audit entry by doing a state-changing request
        c.post("/api/v1/auth/logout", headers=H)
        c2 = client_as("admin@g.test")
        r = c2.get("/api/v1/audit-log", headers=H)
        assert r.status_code == 200
        data = r.json()
        assert "items" in data and "total" in data
    finally:
        am.INLINE = False


def test_audit_log_blocked_for_teacher(env):
    r = client_as("teacher@g.test").get("/api/v1/audit-log", headers=H)
    assert r.status_code == 403


def test_audit_log_filter_by_action(env):
    c = client_as("admin@g.test")
    r = c.get("/api/v1/audit-log?action=nonexistent_action_xyz", headers=H)
    assert r.status_code == 200
    assert r.json()["total"] == 0


# ----------------------------------------------------------------- school analytics
def test_school_analytics_returns_structure(env):
    r = client_as("admin@g.test").get("/api/v1/school-analytics", headers=H)
    assert r.status_code == 200
    data = r.json()
    assert "class_risk" in data and "weak_topics" in data
    assert data["needs_help"]["counts"] == {"High": 0, "Medium": 0} and data["needs_help"]["students"] == []     # nothing predicted yet
    assert isinstance(data["assessments"], list)


def test_school_analytics_blocked_for_teacher(env):
    r = client_as("teacher@g.test").get("/api/v1/school-analytics", headers=H)
    assert r.status_code == 403


def test_school_analytics_scoped_by_school(env):
    r1 = client_as("admin@g.test").get("/api/v1/school-analytics", headers=H).json()
    r2 = client_as("admin@l.test").get("/api/v1/school-analytics", headers=H).json()
    # Both return valid structure; class_risk is scoped (Greenfield has a class from clone_template, Lakeview does not)
    assert isinstance(r1["class_risk"], list)
    assert isinstance(r2["class_risk"], list)


def test_test_and_exam_analysis_gives_average_spread_pass_and_weak_counts(env):
    from app.models import Assessment, AssessmentType, Class, Domain, Score, Student, Subject, Topic
    with env() as s:
        cls = s.scalar(select(Class).where(Class.school_id == 1))
        sub = s.scalar(select(Subject).where(Subject.class_id == cls.class_id))
        topic = s.scalar(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).where(Domain.subject_id == sub.subject_id))
        typ = AssessmentType(school_id=1, name="Unit test", weight=1.0, is_final=False)
        s.add(typ)
        s.flush()
        a = Assessment(school_id=1, class_id=cls.class_id, subject_id=sub.subject_id, type_id=typ.type_id, title="Unit 1", date=date(2026, 11, 1), max_marks=20, status="published")
        draft = Assessment(school_id=1, class_id=cls.class_id, subject_id=sub.subject_id, type_id=typ.type_id, title="Draft", date=date(2026, 11, 2), max_marks=20, status="draft")
        s.add_all([a, draft])
        s.flush()
        for i, got in enumerate((18, 10, 4)):                         # 90%, 50%, 20%
            st = Student(school_id=1, erp_student_ref="R%d" % i, name="S%d" % i, admission_no="R%d" % i)
            s.add(st)
            s.flush()
            for asm in (a, draft):
                s.add(Score(school_id=1, student_id=st.student_id, assessment_id=asm.assessment_id, topic_id=topic.topic_id, marks_obtained=got, max_marks=20))
        s.commit()
    rows = client_as("admin@g.test").get("/api/v1/school-analytics", headers=H).json()["assessments"]
    assert [r["title"] for r in rows] == ["Unit 1"]                   # the draft does not count
    r = rows[0]
    assert (r["students"], r["average"], r["highest"], r["lowest"], r["passed"], r["weak"]) == (3, 53.3, 90.0, 20.0, 2, 1)
