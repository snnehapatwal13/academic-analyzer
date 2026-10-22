"""M3 step 2: teachers and their class / section / subject assignments."""
from datetime import date, datetime, timedelta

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
from app.models import Class, Invitation, Membership, School, Section, Subject, TeacherAssignment, User
from app.services import mailer
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
P = "/api/v1/people"


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    mailer.OUTBOX.clear()
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add_all([School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)),
                   School(school_id=2, name="Lakeview", board="CBSE", academic_year_start=date(2026, 4, 1))])
        s.flush()
        users = {}
        for email, role, sid in (("admin@g.test", "school_admin", 1), ("rao@g.test", "teacher", 1), ("iyer@g.test", "teacher", 1),
                                 ("admin@l.test", "school_admin", 2), ("other@l.test", "teacher", 2), ("parent@g.test", "parent", 1)):
            u = User(email=email, name=email.split("@")[0].title(), password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=sid, user_id=u.user_id, role=role))
            users[email] = u.user_id
        for sid in (1, 2):
            for g in (9, 10):
                clone_template_to_school(s, sid, "CBSE", grade=g, academic_year="2026-27", school_name="x")
            for c in s.scalars(select(Class).where(Class.school_id == sid)):
                for n in ("A", "B"):
                    s.add(Section(school_id=sid, class_id=c.class_id, name=n))
        s.commit()
    env = type("Env", (), {})()
    env.Session, env.users = Session, users
    yield env


def client_as(email):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


def ids(env, school=1):
    with env.Session() as s:
        cls = {c.grade: c.class_id for c in s.scalars(select(Class).where(Class.school_id == school))}
        sec_ = {(c.class_id, x.name): x.section_id for c in s.scalars(select(Class).where(Class.school_id == school))
                for x in s.scalars(select(Section).where(Section.class_id == c.class_id))}
        subj = {(x.class_id, x.name): x.subject_id for x in s.scalars(select(Subject).where(Subject.school_id == school))}
    return cls, sec_, subj


def test_teacher_list_counts_assignments_and_shows_pending_invitations(env):
    admin = client_as("admin@g.test")
    cls, _, _ = ids(env)
    admin.post(P + "/assignments", json=dict(user_id=env.users["rao@g.test"], class_id=cls[10]), headers=H)
    assert admin.post("/api/v1/auth/invite", json=dict(email="new@g.test", name="Newt", role="teacher"), headers=H).status_code == 201
    admin.post("/api/v1/auth/invite", json=dict(email="kid@g.test", name="Kid", role="parent", student_id=None), headers=H)      # refused, not a teacher
    r = admin.get(P + "/teachers").json()
    assert {t["email"]: t["assignments"] for t in r["teachers"]} == {"rao@g.test": 1, "iyer@g.test": 0}                         # no parent, no other school
    assert [p["email"] for p in r["pending"]] == ["new@g.test"]
    with env.Session() as s:                                                                                                    # an expired invitation is not "pending"
        s.query(Invitation).update({Invitation.expires_at: datetime.utcnow() - timedelta(days=1)})
        s.commit()
    assert admin.get(P + "/teachers").json()["pending"] == []


def test_create_list_filter_and_delete(env):
    admin = client_as("admin@g.test")
    cls, sec_, subj = ids(env)
    rao = env.users["rao@g.test"]
    r = admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[10], section_id=sec_[(cls[10], "A")], subject_id=subj[(cls[10], "Mathematics")]), headers=H)
    assert r.status_code == 201
    a = r.json()
    assert (a["teacher"], a["grade"], a["section"], a["subject"], a["is_class_teacher"]) == ("Rao", 10, "A", "Mathematics", False)
    admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[10], subject_id=subj[(cls[10], "Science")]), headers=H)                # all sections
    admin.post(P + "/assignments", json=dict(user_id=env.users["iyer@g.test"], class_id=cls[9]), headers=H)                                  # whole class, any subject
    assert admin.get(P + "/assignments").json()["total"] == 3
    assert admin.get(P + "/assignments", params=dict(user_id=rao)).json()["total"] == 2
    assert admin.get(P + "/assignments", params=dict(class_id=cls[9])).json()["items"][0]["teacher"] == "Iyer"
    assert admin.get(P + "/assignments", params=dict(q="scien")).json()["total"] == 1
    assert len(admin.get(P + "/assignments", params=dict(page_size=2, page=2)).json()["items"]) == 1
    assert admin.delete(P + "/assignments/%d" % a["id"], headers=H).status_code == 200
    assert admin.get(P + "/assignments").json()["total"] == 2
    assert admin.delete(P + "/assignments/%d" % a["id"], headers=H).status_code == 404


def test_validation_rules(env):
    admin = client_as("admin@g.test")
    cls, sec_, subj = ids(env)
    rao = env.users["rao@g.test"]
    post = lambda **b: admin.post(P + "/assignments", json=b, headers=H)  # noqa: E731
    assert post(user_id=rao, class_id=cls[10]).status_code == 201
    assert post(user_id=rao, class_id=cls[10]).status_code == 409                                                       # duplicate
    assert post(user_id=env.users["parent@g.test"], class_id=cls[10]).status_code == 404                                # not a teacher
    assert post(user_id=env.users["admin@g.test"], class_id=cls[10]).status_code == 404                                 # an admin is not a teacher
    assert post(user_id=env.users["other@l.test"], class_id=cls[10]).status_code == 404                                 # teacher of another school
    assert post(user_id=rao, class_id=cls[9], section_id=sec_[(cls[10], "A")]).status_code == 422                       # section of another class
    assert post(user_id=rao, class_id=cls[9], subject_id=subj[(cls[10], "Science")]).status_code == 422                 # subject of another class
    assert post(user_id=rao, class_id=999999).status_code == 404
    assert post(user_id=rao, class_id=cls[10], subject_id=subj[(cls[10], "Science")], is_class_teacher=True).status_code == 422   # class teacher has no subject


def test_one_class_teacher_per_class_or_section(env):
    admin = client_as("admin@g.test")
    cls, sec_, _ = ids(env)
    rao, iyer = env.users["rao@g.test"], env.users["iyer@g.test"]
    ok = admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[10], section_id=sec_[(cls[10], "A")], is_class_teacher=True), headers=H)
    assert ok.status_code == 201 and ok.json()["is_class_teacher"]
    r = admin.post(P + "/assignments", json=dict(user_id=iyer, class_id=cls[10], section_id=sec_[(cls[10], "A")], is_class_teacher=True), headers=H)
    assert r.status_code == 409 and "Rao is already the class teacher of Class 10 section A" in r.json()["detail"]
    assert admin.post(P + "/assignments", json=dict(user_id=iyer, class_id=cls[10], section_id=sec_[(cls[10], "B")], is_class_teacher=True), headers=H).status_code == 201
    assert admin.post(P + "/assignments", json=dict(user_id=iyer, class_id=cls[10], is_class_teacher=True), headers=H).status_code == 201   # whole class
    assert admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[10], is_class_teacher=True), headers=H).status_code == 409


def test_deleting_sections_classes_and_subjects_keeps_things_consistent(env):
    admin = client_as("admin@g.test")
    cls, sec_, subj = ids(env)
    rao = env.users["rao@g.test"]
    admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[10], section_id=sec_[(cls[10], "A")]), headers=H)
    r = admin.delete("/api/v1/academics/sections/%d" % sec_[(cls[10], "A")], headers=H)
    assert r.status_code == 409 and "Teachers are assigned to section A" in r.json()["detail"]                          # blocked
    assert admin.delete("/api/v1/academics/sections/%d" % sec_[(cls[10], "B")], headers=H).status_code == 200            # unassigned section: fine
    admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[9], subject_id=subj[(cls[9], "Science")]), headers=H)
    assert admin.delete("/api/v1/curriculum/subjects/%d" % subj[(cls[9], "Science")], headers=H).status_code == 200      # assignment goes with the subject
    admin.post(P + "/assignments", json=dict(user_id=rao, class_id=cls[9]), headers=H)
    assert admin.delete("/api/v1/academics/classes/%d" % cls[9], headers=H).status_code == 200                           # and with the class
    with env.Session() as s:
        left = s.scalars(select(TeacherAssignment)).all()
        assert [(a.class_id, a.section_id) for a in left] == [(cls[10], sec_[(cls[10], "A")])]


def test_my_assignments_and_permissions(env):
    admin, rao, iyer, other = client_as("admin@g.test"), client_as("rao@g.test"), client_as("iyer@g.test"), client_as("admin@l.test")
    cls, _, subj = ids(env)
    admin.post(P + "/assignments", json=dict(user_id=env.users["rao@g.test"], class_id=cls[10], subject_id=subj[(cls[10], "Mathematics")]), headers=H)
    mine = rao.get(P + "/my-assignments").json()
    assert [(a["grade"], a["subject"]) for a in mine] == [(10, "Mathematics")]
    assert iyer.get(P + "/my-assignments").json() == []
    assert rao.get(P + "/assignments").status_code == 403 and rao.get(P + "/teachers").status_code == 403                 # lists are for admins
    assert rao.post(P + "/assignments", json=dict(user_id=env.users["rao@g.test"], class_id=cls[9]), headers=H).status_code == 403
    assert rao.delete(P + "/assignments/1", headers=H).status_code == 403
    assert TestClient(app).get(P + "/my-assignments").status_code == 401
    assert other.get(P + "/assignments").json()["total"] == 0                                                              # another school
    assert other.get(P + "/teachers").json()["teachers"][0]["email"] == "other@l.test"
    assert other.delete(P + "/assignments/1", headers=H).status_code == 404
    assert other.post(P + "/assignments", json=dict(user_id=env.users["other@l.test"], class_id=cls[10]), headers=H).status_code == 404   # Greenfield's class
