"""M2 step 2: academic years, classes and sections. Real tokens, in-memory database."""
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
from app.models import AcademicYear, Assessment, AssessmentType, Class, Enrolment, Membership, School, Section, Student, Subject, Topic, User
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
A = "/api/v1/academics"


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add_all([School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)),
                   School(school_id=2, name="Lakeview", board="ICSE", academic_year_start=date(2026, 4, 1))])
        s.flush()
        for email, role, sid in (("admin@g.test", "school_admin", 1), ("teacher@g.test", "teacher", 1), ("admin@l.test", "school_admin", 2)):
            u = User(email=email, name=email, password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=sid, user_id=u.user_id, role=role))
        s.commit()
    yield Session


def client_as(email):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


def test_first_year_becomes_current_and_only_one_stays_current(env):
    c = client_as("admin@g.test")
    r = c.post(A + "/years", json=dict(label="2026-27"), headers=H)
    assert r.status_code == 201 and r.json()["is_current"] and r.json()["start_date"] == "2026-04-01" and r.json()["end_date"] == "2027-03-31"
    second = c.post(A + "/years", json=dict(label="2027-28", make_current=True), headers=H).json()
    ys = {y["label"]: y["is_current"] for y in c.get(A + "/years").json()}
    assert ys == {"2026-27": False, "2027-28": True}
    r = c.patch(A + "/years/%d" % second["id"], json=dict(is_current=False), headers=H)
    assert r.status_code == 409                                                       # cannot leave a school with no current year


@pytest.mark.parametrize("label", ["2026", "2026-28", "26-27", "abcd-ef"])
def test_year_label_must_be_consecutive(env, label):
    assert client_as("admin@g.test").post(A + "/years", json=dict(label=label), headers=H).status_code == 422


def test_duplicate_year_and_deleting_years(env):
    c = client_as("admin@g.test")
    y1 = c.post(A + "/years", json=dict(label="2026-27"), headers=H).json()
    assert c.post(A + "/years", json=dict(label="2026-27"), headers=H).status_code == 409
    c.post(A + "/years", json=dict(label="2027-28"), headers=H)
    assert c.delete(A + "/years/%d" % y1["id"], headers=H).status_code == 409           # current year
    assert c.patch(A + "/years/%d" % y1["id"], json=dict(label="2025-26"), headers=H).status_code == 200   # no classes yet: rename is fine
    c.post(A + "/classes", json=dict(grade=9, academic_year="2025-26"), headers=H)
    assert c.patch(A + "/years/%d" % y1["id"], json=dict(label="2026-27"), headers=H).status_code == 409   # has a class now
    assert c.delete(A + "/years/%d" % y1["id"], headers=H).status_code == 409


def test_classes_from_template_and_empty(env):
    c = client_as("admin@g.test")
    c.post(A + "/years", json=dict(label="2026-27"), headers=H)
    r = c.post(A + "/classes", json=dict(grade=10, academic_year="2026-27", from_template=True), headers=H)
    assert r.status_code == 201 and r.json()["subjects"] == 4
    assert c.post(A + "/classes", json=dict(grade=10, academic_year="2026-27"), headers=H).status_code == 409        # duplicate
    assert c.post(A + "/classes", json=dict(grade=8, academic_year="2026-27", from_template=True), headers=H).status_code == 422   # no CBSE template for 8
    empty = c.post(A + "/classes", json=dict(grade=8, academic_year="2026-27"), headers=H)
    assert empty.status_code == 201 and empty.json()["subjects"] == 0
    assert c.post(A + "/classes", json=dict(grade=13, academic_year="2026-27"), headers=H).status_code == 422
    assert c.post(A + "/classes", json=dict(grade=7, academic_year="2030-31"), headers=H).status_code == 404         # year must exist


def test_template_classes_register_their_year(env):
    with env() as s:
        clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2026-27", school_name="Greenfield")
        s.commit()
        y = s.scalar(select(AcademicYear).where(AcademicYear.school_id == 1))
        assert y.label == "2026-27" and y.is_current


def test_sections_add_duplicate_and_blocked_delete(env):
    c = client_as("admin@g.test")
    c.post(A + "/years", json=dict(label="2026-27"), headers=H)
    cls = c.post(A + "/classes", json=dict(grade=9, academic_year="2026-27"), headers=H).json()
    sa = c.post(A + "/classes/%d/sections" % cls["id"], json=dict(name="A"), headers=H)
    assert sa.status_code == 201
    assert c.post(A + "/classes/%d/sections" % cls["id"], json=dict(name="a"), headers=H).status_code == 409
    assert c.post(A + "/classes/%d/sections" % cls["id"], json=dict(name="  "), headers=H).status_code == 422
    c.post(A + "/classes/%d/sections" % cls["id"], json=dict(name="B"), headers=H)
    with env() as s:
        st = Student(school_id=1, erp_student_ref="x", name="Asha")
        s.add(st)
        s.flush()
        s.add(Enrolment(school_id=1, student_id=st.student_id, class_id=cls["id"], section="A", academic_year="2026-27"))
        s.commit()
    names = {x["name"]: x["students"] for x in c.get(A + "/classes/%d/sections" % cls["id"]).json()}
    assert names == {"A": 1, "B": 0}
    assert c.delete(A + "/sections/%d" % sa.json()["id"], headers=H).status_code == 409        # students are in A
    assert c.get(A + "/classes?q=9").json()["items"][0]["students"] == 1


def test_class_with_students_or_assessments_cannot_be_deleted_but_empty_template_class_can(env):
    c = client_as("admin@g.test")
    c.post(A + "/years", json=dict(label="2026-27"), headers=H)
    keep = c.post(A + "/classes", json=dict(grade=10, academic_year="2026-27", from_template=True), headers=H).json()
    gone = c.post(A + "/classes", json=dict(grade=9, academic_year="2026-27", from_template=True), headers=H).json()
    with env() as s:
        sub = s.scalar(select(Subject).where(Subject.class_id == keep["id"]))
        t = s.scalar(select(AssessmentType))
        s.add(Assessment(school_id=1, class_id=keep["id"], subject_id=sub.subject_id, type_id=t.type_id, title="UT1", date=date(2026, 7, 1), max_marks=20))
        s.commit()
    r = c.delete(A + "/classes/%d" % keep["id"], headers=H)
    assert r.status_code == 409 and "assessments" in r.json()["detail"]
    assert c.delete(A + "/classes/%d" % gone["id"], headers=H).status_code == 200
    with env() as s:
        assert s.scalar(select(func.count()).select_from(Subject).where(Subject.class_id == gone["id"])) == 0
        assert s.scalar(select(func.count()).select_from(Subject).where(Subject.class_id == keep["id"])) == 4      # the other class is untouched


def test_listing_filters_and_pages(env):
    c = client_as("admin@g.test")
    for y in ("2026-27", "2027-28"):
        c.post(A + "/years", json=dict(label=y), headers=H)
        for g in (8, 9, 10):
            c.post(A + "/classes", json=dict(grade=g, academic_year=y), headers=H)
    assert c.get(A + "/classes").json()["total"] == 6
    assert c.get(A + "/classes?year=2027-28").json()["total"] == 3
    assert c.get(A + "/classes?q=Class 10").json()["total"] == 2
    p = c.get(A + "/classes?page_size=4&page=2").json()
    assert len(p["items"]) == 2 and p["total"] == 6


def test_roles_and_school_isolation(env):
    admin, teacher, other = client_as("admin@g.test"), client_as("teacher@g.test"), client_as("admin@l.test")
    admin.post(A + "/years", json=dict(label="2026-27"), headers=H)
    cls = admin.post(A + "/classes", json=dict(grade=9, academic_year="2026-27"), headers=H).json()
    assert teacher.get(A + "/classes").status_code == 200                                        # staff may read
    assert teacher.post(A + "/years", json=dict(label="2027-28"), headers=H).status_code == 403    # but not change
    assert teacher.post(A + "/classes/%d/sections" % cls["id"], json=dict(name="A"), headers=H).status_code == 403
    assert TestClient(app).get(A + "/years").status_code == 401
    assert other.get(A + "/classes").json()["total"] == 0                                        # another school sees nothing
    assert other.delete(A + "/classes/%d" % cls["id"], headers=H).status_code == 404
    assert other.post(A + "/classes/%d/sections" % cls["id"], json=dict(name="A"), headers=H).status_code == 404
    assert admin.get(A + "/classes").json()["total"] == 1


def test_classes_can_be_listed_for_the_current_year_without_naming_it(env):
    c = client_as("admin@g.test")
    c.post(A + "/years", json=dict(label="2026-27"), headers=H)
    c.post(A + "/years", json=dict(label="2027-28"), headers=H)
    c.post(A + "/classes", json=dict(grade=9, academic_year="2026-27"), headers=H)
    c.post(A + "/classes", json=dict(grade=9, academic_year="2027-28"), headers=H)
    assert [x["academic_year"] for x in c.get(A + "/classes?year=current").json()["items"]] == ["2026-27"]
    c.patch(A + "/years/%d" % next(y["id"] for y in c.get(A + "/years").json() if y["label"] == "2027-28"), json=dict(is_current=True), headers=H)
    assert [x["academic_year"] for x in c.get(A + "/classes?year=current").json()["items"]] == ["2027-28"]
