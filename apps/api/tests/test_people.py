"""M3 step 1: students, enrolments and CSV import."""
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
from app.models import Assessment, AssessmentType, Class, Enrolment, Guardian, Membership, School, Score, Section, Student, Subject, Topic, User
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
    Session = sessionmaker(engine, expire_on_commit=False)
    with Session() as s:
        s.add_all([School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)),
                   School(school_id=2, name="Lakeview", board="CBSE", academic_year_start=date(2026, 4, 1))])
        s.flush()
        for email, role, sid in (("admin@g.test", "school_admin", 1), ("teacher@g.test", "teacher", 1), ("admin@l.test", "school_admin", 2)):
            u = User(email=email, name=email.split("@")[0], password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=sid, user_id=u.user_id, role=role))
        for sid in (1, 2):
            for g in (9, 10):
                clone_template_to_school(s, sid, "CBSE", grade=g, academic_year="2026-27", school_name="x")
            for c in s.scalars(select(Class).where(Class.school_id == sid)):
                for n in ("A", "B"):
                    s.add(Section(school_id=sid, class_id=c.class_id, name=n))
        s.commit()
    yield Session


def client_as(email):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


def class_ids(Session, school=1):
    with Session() as s:
        return {c.grade: c.class_id for c in s.scalars(select(Class).where(Class.school_id == school))}


def test_add_student_enrolment_and_rules(env):
    c = client_as("admin@g.test")
    c10 = class_ids(env)[10]
    r = c.post(P + "/students", json=dict(class_id=c10, admission_no="A1", name="Asha", section="a"), headers=H)
    assert r.status_code == 201
    rows = c.get(P + "/students").json()["items"]
    assert len(rows) == 1 and rows[0]["section"] == "A" and rows[0]["grade"] == 10 and rows[0]["academic_year"] == "2026-27"      # stored spelling
    assert c.post(P + "/students", json=dict(class_id=c10, admission_no="a1", name="Other"), headers=H).status_code == 409           # duplicate admission no
    r = c.post(P + "/students", json=dict(class_id=c10, admission_no="A2", name="Bela", section="Z"), headers=H)
    assert r.status_code == 422 and "Section Z does not exist in Class 10" in r.json()["detail"]
    assert c.post(P + "/students", json=dict(class_id=c10, admission_no="A3", name="  "), headers=H).status_code == 422
    assert c.post(P + "/students", json=dict(class_id=c10, admission_no="  ", name="X"), headers=H).status_code == 422
    assert c.get(P + "/students").json()["total"] == 1                                                                         # nothing half-saved
    with env() as s:
        st = s.scalar(select(Student))
        assert st.erp_student_ref == "A1" and st.admission_no == "A1"


def test_one_class_per_year_and_withdraw_restore(env):
    c = client_as("admin@g.test")
    ids = class_ids(env)
    c.post(P + "/students", json=dict(class_id=ids[10], admission_no="A1", name="Asha"), headers=H)
    csv_text = "admission_no,name,class\nA1,Asha,9\n"
    r = c.post(P + "/students/import/preview", json=dict(csv=csv_text), headers=H).json()
    assert r["counts"]["error"] == 1 and "already enrolled in Class 10" in r["rows"][0]["errors"][0]
    enrol = c.get(P + "/students").json()["items"][0]["enrolment_id"]
    assert c.patch(P + "/enrolments/%d" % enrol, json=dict(status="withdrawn"), headers=H).status_code == 200
    assert c.get(P + "/students").json()["total"] == 0 and c.get(P + "/students?status=withdrawn").json()["total"] == 1
    assert c.get(P + "/students?status=all").json()["total"] == 1
    r = c.post(P + "/students/import/commit", json=dict(csv=csv_text), headers=H).json()          # withdrawn in 10, so Class 9 is now allowed
    assert r["counts"]["update"] == 1 and r["counts"]["error"] == 0
    assert c.patch(P + "/enrolments/%d" % enrol, json=dict(status="active"), headers=H).status_code == 409    # already active in Class 9
    assert c.patch(P + "/enrolments/%d" % enrol, json=dict(status="gone"), headers=H).status_code == 422


def test_edit_student_and_section(env):
    c = client_as("admin@g.test")
    ids = class_ids(env)
    c.post(P + "/students", json=dict(class_id=ids[10], admission_no="A1", name="Asha", section="A"), headers=H)
    c.post(P + "/students", json=dict(class_id=ids[10], admission_no="A2", name="Bela"), headers=H)
    asha = next(i for i in c.get(P + "/students").json()["items"] if i["admission_no"] == "A1")
    assert c.patch(P + "/students/%d" % asha["student_id"], json=dict(name="Asha V", admission_no="A9"), headers=H).status_code == 200
    assert c.patch(P + "/students/%d" % asha["student_id"], json=dict(admission_no="a2"), headers=H).status_code == 409
    assert c.patch(P + "/enrolments/%d" % asha["enrolment_id"], json=dict(section="b"), headers=H).json()["section"] == "B"
    assert c.patch(P + "/enrolments/%d" % asha["enrolment_id"], json=dict(section="C"), headers=H).status_code == 422
    assert c.patch(P + "/enrolments/%d" % asha["enrolment_id"], json=dict(clear_section=True), headers=H).json()["section"] is None
    got = next(i for i in c.get(P + "/students?q=a9").json()["items"])
    assert got["name"] == "Asha V"


def test_delete_rules(env):
    c = client_as("admin@g.test")
    ids = class_ids(env)
    a = c.post(P + "/students", json=dict(class_id=ids[10], admission_no="A1", name="Asha"), headers=H).json()
    b = c.post(P + "/students", json=dict(class_id=ids[10], admission_no="A2", name="Bela"), headers=H).json()
    d = c.post(P + "/students", json=dict(class_id=ids[10], admission_no="A3", name="Chitra"), headers=H).json()
    with env() as s:
        sub = s.scalar(select(Subject).where(Subject.class_id == ids[10]))
        t = s.scalar(select(AssessmentType).where(AssessmentType.school_id == 1))
        topic = s.scalar(select(Topic).where(Topic.school_id == 1))
        asm = Assessment(school_id=1, class_id=ids[10], subject_id=sub.subject_id, type_id=t.type_id, title="UT", date=date(2026, 7, 1), max_marks=10)
        s.add(asm)
        s.flush()
        s.add(Score(school_id=1, student_id=a["student_id"], assessment_id=asm.assessment_id, topic_id=topic.topic_id, marks_obtained=5, max_marks=10))
        u = User(email="p@x.test", name="P", password_hash="x")
        s.add(u)
        s.flush()
        s.add(Guardian(school_id=1, user_id=u.user_id, student_id=b["student_id"], relationship="mother"))
        s.commit()
    r = c.delete(P + "/students/%d" % a["student_id"], headers=H)
    assert r.status_code == 409 and "has marks" in r.json()["detail"]
    assert c.delete(P + "/students/%d" % b["student_id"], headers=H).status_code == 409                   # a parent is linked
    assert c.delete(P + "/students/%d" % d["student_id"], headers=H).status_code == 200
    assert c.get(P + "/students?status=all").json()["total"] == 2


def test_csv_preview_saves_nothing_and_reports_each_row(env):
    c = client_as("admin@g.test")
    text = ("Admission No,Student Name,Grade,Section,Year\n"
            "S1,Asha,10,A,\n"                       # ok (aliases for the headers, current year by default)
            "S2,Bela,10,Z,\n"                       # section does not exist
            "S3,,10,A,\n"                           # name missing
            "S4,Dev,seven,A,\n"                     # class not a number
            "S5,Esha,11,A,\n"                       # class 11 does not exist
            "S1,Asha again,10,B,\n"                 # repeats S1
            "S6,Farid,9,B,2027-28\n"                # year does not exist
            ",,,,\n"                                # blank line: ignored
            "S7,Gita,9,,\n")                        # ok, no section
    r = c.post(P + "/students/import/preview", json=dict(csv=text), headers=H).json()
    assert r["counts"] == dict(new=2, update=0, error=6) and not r["committed"]
    by = {x["line"]: x for x in r["rows"]}
    assert by[2]["status"] == "new" and by[10]["status"] == "new"
    assert "Section Z does not exist in Class 10" in by[3]["errors"][0]
    assert "Name is required" in by[4]["errors"][0]
    assert "Class must be a number" in by[5]["errors"][0]
    assert "Class 11 does not exist in 2026-27" in by[6]["errors"][0]
    assert "already on line 2" in by[7]["errors"][0]
    assert "Class 9 does not exist in 2027-28" in by[8]["errors"][0]
    assert c.get(P + "/students?status=all").json()["total"] == 0                                          # preview saved nothing


def test_csv_commit_saves_good_rows_and_is_idempotent(env):
    c = client_as("admin@g.test")
    text = "﻿admission_no,name,class,section\nS1,Asha,10,A\nS2,Bela,10,Q\nS3,Chitra,9,B\n"            # BOM as Excel writes it
    r = c.post(P + "/students/import/commit", json=dict(csv=text), headers=H).json()
    assert r["committed"] and r["counts"] == dict(new=2, update=0, error=1)
    assert c.get(P + "/students").json()["total"] == 2
    again = c.post(P + "/students/import/commit", json=dict(csv=text.replace("Asha", "Asha V")), headers=H).json()
    assert again["counts"] == dict(new=0, update=2, error=1)
    names = {i["admission_no"]: i["name"] for i in c.get(P + "/students").json()["items"]}
    assert names == {"S1": "Asha V", "S3": "Chitra"} and c.get(P + "/students?status=all").json()["total"] == 2   # no duplicates


def test_csv_file_level_errors(env):
    c = client_as("admin@g.test")
    r = c.post(P + "/students/import/preview", json=dict(csv="id,fullname\n1,Asha\n"), headers=H)
    assert r.status_code == 422 and "admission_no, name, class" in r.json()["detail"]
    assert c.post(P + "/students/import/preview", json=dict(csv=""), headers=H).status_code == 422
    big = "admission_no,name,class\n" + "".join("X%d,N,10\n" % i for i in range(5001))
    assert c.post(P + "/students/import/preview", json=dict(csv=big), headers=H).status_code == 413


def test_import_300_students_with_a_few_bad_rows(env):
    c = client_as("admin@g.test")
    lines = ["admission_no,name,class,section"]
    for i in range(300):
        lines.append("N%03d,Student %03d,%d,%s" % (i, i, 10 if i % 2 else 9, "A" if i % 3 else "B"))
    lines[10] = "N009,Bad Section,10,Q"
    lines[20] = "N019,,10,A"
    lines[30] = "N029,Bad Class,12,A"
    text = "\n".join(lines) + "\n"
    r = c.post(P + "/students/import/commit", json=dict(csv=text), headers=H).json()
    assert r["counts"] == dict(new=297, update=0, error=3)
    page = c.get(P + "/students?page_size=50&page=6").json()
    assert page["total"] == 297 and len(page["items"]) == 47
    assert c.get(P + "/students?class_id=%d&section=B" % class_ids(env)[10]).json()["total"] > 0
    assert c.get(P + "/students?q=Student 150").json()["total"] == 1
    with env() as s:
        assert s.scalar(select(func.count()).select_from(Student)) == 297 and s.scalar(select(func.count()).select_from(Enrolment)) == 297


def test_template_roles_and_isolation(env):
    admin, teacher, other = client_as("admin@g.test"), client_as("teacher@g.test"), client_as("admin@l.test")
    assert teacher.get(P + "/students/import/template").text.startswith("admission_no,name,class,section,academic_year")
    ids = class_ids(env)
    a = admin.post(P + "/students", json=dict(class_id=ids[10], admission_no="A1", name="Asha"), headers=H).json()
    assert teacher.get(P + "/students").status_code == 200
    assert teacher.post(P + "/students", json=dict(class_id=ids[10], admission_no="A2", name="B"), headers=H).status_code == 403
    assert teacher.post(P + "/students/import/commit", json=dict(csv="admission_no,name,class\nA2,B,10\n"), headers=H).status_code == 403
    assert TestClient(app).get(P + "/students").status_code == 401
    assert other.get(P + "/students").json()["total"] == 0
    assert other.patch(P + "/students/%d" % a["student_id"], json=dict(name="Hacked"), headers=H).status_code == 404
    assert other.delete(P + "/students/%d" % a["student_id"], headers=H).status_code == 404
    assert other.post(P + "/students", json=dict(class_id=ids[10], admission_no="Z", name="Z"), headers=H).status_code == 404       # another school's class
    r = other.post(P + "/students/import/preview", json=dict(csv="admission_no,name,class\nA1,Same number,10\n"), headers=H).json()
    assert r["counts"]["new"] == 1                                         # the same admission number is allowed in another school


def test_promote_students_to_next_year(env):
    c = client_as("admin@g.test")
    ids = class_ids(env)
    with env() as s:
        nxt = clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2027-28", school_name="x")
        s.commit()
        to_id = s.scalar(select(Class.class_id).where(Class.school_id == 1, Class.grade == 10, Class.academic_year == "2027-28"))
        s.add(Section(school_id=1, class_id=to_id, name="A"))
        s.commit()
    c.post(P + "/students", json=dict(class_id=ids[9], admission_no="A1", name="Asha", section="A"), headers=H)
    c.post(P + "/students", json=dict(class_id=ids[9], admission_no="A2", name="Bala", section="B"), headers=H)
    body = dict(from_class_id=ids[9], to_class_id=to_id)
    assert c.post(P + "/students/promote", json=dict(from_class_id=ids[9], to_class_id=ids[10]), headers=H).status_code == 422   # same year
    assert c.post(P + "/students/promote", json=body, headers=H).json() == dict(moved=2, skipped=0)
    assert c.post(P + "/students/promote", json=body, headers=H).json() == dict(moved=0, skipped=2)                          # safe to repeat
    new = c.get(P + "/students?year=2027-28").json()["items"]
    assert {r["name"]: r["section"] for r in new} == {"Asha": "A", "Bala": None}            # section kept only where the new class has it
    assert c.get(P + "/students?year=2026-27&class_id=%d" % ids[9]).json()["total"] == 2     # last year's history stays
