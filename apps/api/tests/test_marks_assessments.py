"""M4 step 1: creating assessments and tagging topics with marks."""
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
from app.models import (Assessment, AssessmentType, Class, Domain, Enrolment, Membership, School, Score, Section, Student, Subject, TeacherAssignment, Topic, User)
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
M = "/api/v1/marks"


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    e = type("Env", (), {})()
    with Session() as s:
        s.add_all([School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)),
                   School(school_id=2, name="Lakeview", board="CBSE", academic_year_start=date(2026, 4, 1))])
        s.flush()
        for sid in (1, 2):
            clone_template_to_school(s, sid, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        e.cls = s.scalar(select(Class.class_id).where(Class.school_id == 1))
        e.cls2 = s.scalar(select(Class.class_id).where(Class.school_id == 2))
        e.sec = {}
        for n in ("A", "B"):
            x = Section(school_id=1, class_id=e.cls, name=n)
            s.add(x)
            s.flush()
            e.sec[n] = x.section_id
        e.subj = {x.name: x.subject_id for x in s.scalars(select(Subject).where(Subject.class_id == e.cls))}
        e.types = {t.name: t.type_id for t in s.scalars(select(AssessmentType).where(AssessmentType.school_id == 1))}
        e.topics = {}
        for sub_name, sid in e.subj.items():
            e.topics[sub_name] = [t.topic_id for t in s.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).where(Domain.subject_id == sid).order_by(Topic.topic_id))]
        users = {}
        for key, role, school in (("admin", "school_admin", 1), ("rao", "teacher", 1), ("sen", "teacher", 1), ("miss", "teacher", 1), ("idle", "teacher", 1), ("ladmin", "school_admin", 2)):
            u = User(email="%s@g.test" % key, name=key.title(), password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=school, user_id=u.user_id, role=role))
            users[key] = u.user_id
        # rao: Mathematics, every section.  sen: every subject, section A only.  miss: Science, section B only.
        s.add(TeacherAssignment(school_id=1, user_id=users["rao"], class_id=e.cls, subject_id=e.subj["Mathematics"]))
        s.add(TeacherAssignment(school_id=1, user_id=users["sen"], class_id=e.cls, section_id=e.sec["A"]))
        s.add(TeacherAssignment(school_id=1, user_id=users["miss"], class_id=e.cls, section_id=e.sec["B"], subject_id=e.subj["Science"]))
        for i, (n, sec_) in enumerate((("Asha", "A"), ("Bela", "B"), ("Chitra", "A"))):
            st = Student(school_id=1, erp_student_ref=n, name=n, admission_no="A%d" % i)
            s.add(st)
            s.flush()
            s.add(Enrolment(school_id=1, student_id=st.student_id, class_id=e.cls, section=sec_, academic_year="2026-27"))
        s.commit()
    e.Session, e.users = Session, users
    yield e


def client_as(key):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email="%s@g.test" % key, password=PW)).status_code == 200
    return c


def body(e, subject="Mathematics", **over):
    t = e.topics[subject]
    b = dict(class_id=e.cls, subject_id=e.subj[subject], type_id=e.types["Unit test"], title="Unit test 1", date="2026-07-01", max_marks=20,
             topics=[dict(topic_id=t[0], marks=12), dict(topic_id=t[1], marks=8)])
    b.update(over)
    return b


def test_admin_creates_a_draft_with_topic_marks(env):
    admin = client_as("admin")
    r = admin.post(M + "/assessments", json=body(env), headers=H)
    assert r.status_code == 201, r.text
    a = r.json()
    assert (a["status"], a["subject"], a["type"], a["max_marks"], a["source"], a["created_by"]) == ("draft", "Mathematics", "Unit test", 20, "school", "Admin")
    assert a["sections"] is None and a["students"] == 3 and a["editable"] and a["published_at"] is None
    assert [(t["name"], t["marks"]) for t in a["topics"]] == [("Polynomials", 12), ("Quadratic Equations", 8)]
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(Score)) == 0                      # a draft writes no scores, so the analytics never see it


def test_sections_are_normalised_and_count_their_students(env):
    admin = client_as("admin")
    a = admin.post(M + "/assessments", json=body(env, sections=["b", "B"]), headers=H).json()
    assert a["sections"] == ["B"] and a["students"] == 1
    assert admin.post(M + "/assessments", json=body(env, sections=["A", "B"]), headers=H).json()["students"] == 3
    r = admin.post(M + "/assessments", json=body(env, sections=["Z"]), headers=H)
    assert r.status_code == 422 and "Section Z does not exist in Class 10" in r.json()["detail"]
    assert admin.post(M + "/assessments", json=body(env, sections=[]), headers=H).json()["sections"] is None


def test_topic_marks_rules(env):
    admin = client_as("admin")
    t = env.topics["Mathematics"]
    post = lambda **o: admin.post(M + "/assessments", json=body(env, **o), headers=H)  # noqa: E731
    r = post(topics=[dict(topic_id=t[0], marks=12), dict(topic_id=t[1], marks=7)])
    assert r.status_code == 422 and "add up to 19, not 20" in r.json()["detail"]
    assert post(topics=[]).status_code == 422
    assert post(topics=[dict(topic_id=t[0], marks=10), dict(topic_id=t[0], marks=10)]).status_code == 422                      # same topic twice
    assert post(topics=[dict(topic_id=t[0], marks=20), dict(topic_id=t[1], marks=0)]).status_code == 422                       # zero marks
    assert post(topics=[dict(topic_id=env.topics["Science"][0], marks=20)]).status_code == 422                                  # topic of another subject
    assert post(topics=[dict(topic_id=999999, marks=20)]).status_code == 422
    assert post(topics=[dict(topic_id=t[0], marks=0.1), dict(topic_id=t[1], marks=19.9)]).status_code == 201                    # decimals: 0.1 + 19.9 = 20
    assert post(topics=[dict(topic_id=t[0], marks=6.7), dict(topic_id=t[1], marks=6.7), dict(topic_id=t[2], marks=6.6)]).status_code == 201   # float noise tolerated
    with env.Session() as s:
        s.get(Topic, t[1]).is_active = False
        s.commit()
    r = post()
    assert r.status_code == 422 and "is archived" in r.json()["detail"]


def test_other_rules(env):
    admin = client_as("admin")
    post = lambda **o: admin.post(M + "/assessments", json=body(env, **o), headers=H)  # noqa: E731
    assert post(title="  ").status_code == 422
    assert post(max_marks=0).status_code == 422
    assert post(type_id=env.types["Yearly"]).status_code == 422                                                                  # the final exam comes from the ERP
    r = post(type_id=env.types["Reassessment"])
    assert r.status_code == 422 and "improvement loop" in r.json()["detail"]
    assert post(type_id=999999).status_code == 404
    assert post(class_id=999999).status_code == 404
    with env.Session() as s:
        other = s.scalar(select(Subject.subject_id).where(Subject.school_id == 2))
    assert post(subject_id=other).status_code == 404                                                                             # another school's subject


def test_teachers_can_only_create_for_what_they_teach(env):
    rao, sen, miss, idle = client_as("rao"), client_as("sen"), client_as("miss"), client_as("idle")
    assert rao.post(M + "/assessments", json=body(env), headers=H).status_code == 201                                          # Mathematics, all sections
    assert rao.post(M + "/assessments", json=body(env, sections=["B"]), headers=H).status_code == 201
    r = rao.post(M + "/assessments", json=body(env, "Science"), headers=H)
    assert r.status_code == 403 and "you are assigned to" in r.json()["detail"]                                                 # not his subject
    assert sen.post(M + "/assessments", json=body(env, sections=["A"]), headers=H).status_code == 201                          # any subject, section A
    assert sen.post(M + "/assessments", json=body(env, "Science", sections=["A"]), headers=H).status_code == 201
    assert sen.post(M + "/assessments", json=body(env), headers=H).status_code == 403                                           # whole class, but only section A
    assert sen.post(M + "/assessments", json=body(env, sections=["A", "B"]), headers=H).status_code == 403
    assert sen.post(M + "/assessments", json=body(env, sections=["B"]), headers=H).status_code == 403
    assert miss.post(M + "/assessments", json=body(env, "Science", sections=["B"]), headers=H).status_code == 201
    assert miss.post(M + "/assessments", json=body(env, "Science", sections=["A"]), headers=H).status_code == 403
    assert miss.post(M + "/assessments", json=body(env, "Mathematics", sections=["B"]), headers=H).status_code == 403
    assert idle.post(M + "/assessments", json=body(env), headers=H).status_code == 403


def test_listing_is_scoped_filtered_and_paged(env):
    admin, rao, sen, miss, idle = (client_as(k) for k in ("admin", "rao", "sen", "miss", "idle"))
    admin.post(M + "/assessments", json=body(env, title="Maths all"), headers=H)
    admin.post(M + "/assessments", json=body(env, title="Maths B", sections=["B"]), headers=H)
    admin.post(M + "/assessments", json=body(env, "Science", title="Science A", sections=["A"]), headers=H)
    admin.post(M + "/assessments", json=body(env, "Science", title="Science B", sections=["B"]), headers=H)
    titles = lambda c, **q: sorted(i["title"] for i in c.get(M + "/assessments", params=q).json()["items"])  # noqa: E731
    assert titles(admin) == ["Maths B", "Maths all", "Science A", "Science B"]
    assert titles(rao) == ["Maths B", "Maths all"]                                                  # Mathematics only
    assert titles(sen) == ["Maths all", "Science A"]                                                # section A (or whole-class) assessments
    assert titles(miss) == ["Science B"]
    assert titles(idle) == []
    assert titles(admin, subject_id=env.subj["Science"]) == ["Science A", "Science B"]
    assert titles(admin, q="maths") == ["Maths B", "Maths all"]
    assert titles(admin, status="published") == []
    assert titles(admin, class_id=env.cls) != [] and titles(admin, class_id=999999) == []
    page = admin.get(M + "/assessments", params=dict(page_size=3, page=2)).json()
    assert page["total"] == 4 and len(page["items"]) == 1
    assert client_as("ladmin").get(M + "/assessments").json()["total"] == 0                       # another school


def test_reading_one_assessment_respects_scope(env):
    admin, rao = client_as("admin"), client_as("rao")
    sci = admin.post(M + "/assessments", json=body(env, "Science", title="Sci"), headers=H).json()["id"]
    mat = admin.post(M + "/assessments", json=body(env, title="Mat"), headers=H).json()["id"]
    assert rao.get(M + "/assessments/%d" % mat).json()["title"] == "Mat"
    assert rao.get(M + "/assessments/%d" % sci).status_code == 403
    assert client_as("ladmin").get(M + "/assessments/%d" % mat).status_code == 404
    assert admin.get(M + "/assessments/999999").status_code == 404


def test_editing_a_draft(env):
    admin, rao, sen = client_as("admin"), client_as("rao"), client_as("sen")
    t = env.topics["Mathematics"]
    a = rao.post(M + "/assessments", json=body(env), headers=H).json()["id"]
    r = rao.patch(M + "/assessments/%d" % a, json=dict(title="Renamed", date="2026-08-02", type_id=env.types["PT1"]), headers=H).json()
    assert (r["title"], r["date"], r["type"]) == ("Renamed", "2026-08-02", "PT1")
    r = rao.patch(M + "/assessments/%d" % a, json=dict(max_marks=30, topics=[dict(topic_id=t[0], marks=10), dict(topic_id=t[2], marks=20)]), headers=H).json()
    assert r["max_marks"] == 30 and [(x["topic_id"], x["marks"]) for x in r["topics"]] == [(t[0], 10), (t[2], 20)]
    assert rao.patch(M + "/assessments/%d" % a, json=dict(max_marks=40), headers=H).status_code == 422                     # marks and topics go together
    assert rao.patch(M + "/assessments/%d" % a, json=dict(max_marks=40, topics=[dict(topic_id=t[0], marks=10)]), headers=H).status_code == 422
    assert rao.patch(M + "/assessments/%d" % a, json=dict(type_id=env.types["Yearly"]), headers=H).status_code == 422
    assert rao.patch(M + "/assessments/%d" % a, json=dict(title=" "), headers=H).status_code == 422
    assert sen.patch(M + "/assessments/%d" % a, json=dict(title="x"), headers=H).status_code == 403                         # sen teaches section A only; this is the whole class
    assert rao.patch(M + "/assessments/%d" % a, json=dict(sections=["B"]), headers=H).json()["sections"] == ["B"]
    assert rao.patch(M + "/assessments/%d" % a, json=dict(sections=[]), headers=H).json()["sections"] is None             # back to every section
    assert rao.patch(M + "/assessments/%d" % a, json=dict(sections=["Z"]), headers=H).status_code == 422
    assert admin.patch(M + "/assessments/%d" % a, json=dict(title="Admin edit"), headers=H).json()["title"] == "Admin edit"


def test_published_and_erp_assessments_are_locked(env):
    admin = client_as("admin")
    a = admin.post(M + "/assessments", json=body(env), headers=H).json()["id"]
    with env.Session() as s:
        s.get(Assessment, a).status = "published"
        erp = Assessment(school_id=1, class_id=env.cls, subject_id=env.subj["Mathematics"], type_id=env.types["PT1"], title="From ERP", date=date(2026, 6, 1),
                         max_marks=10, erp_exam_ref="EX1", status="draft")
        s.add(erp)
        s.commit()
        erp_id = erp.assessment_id
    r = admin.patch(M + "/assessments/%d" % a, json=dict(title="x"), headers=H)
    assert r.status_code == 409 and "locked" in r.json()["detail"]
    assert admin.delete(M + "/assessments/%d" % a, headers=H).status_code == 409
    assert admin.get(M + "/assessments/%d" % a).json()["editable"] is False
    r = admin.patch(M + "/assessments/%d" % erp_id, json=dict(title="x"), headers=H)
    assert r.status_code == 409 and "ERP" in r.json()["detail"]
    assert admin.get(M + "/assessments/%d" % erp_id).json()["source"] == "erp"


def test_deleting_a_draft(env):
    admin, rao, sen = client_as("admin"), client_as("rao"), client_as("sen")
    a = rao.post(M + "/assessments", json=body(env), headers=H).json()["id"]
    assert sen.delete(M + "/assessments/%d" % a, headers=H).status_code == 403
    assert rao.delete(M + "/assessments/%d" % a, headers=H).status_code == 200
    assert admin.get(M + "/assessments/%d" % a).status_code == 404
    assert admin.delete(M + "/assessments/%d" % a, headers=H).status_code == 404


def test_signed_out_students_and_parents_are_refused(env):
    assert TestClient(app).get(M + "/assessments").status_code == 401
    with env.Session() as s:
        u = User(email="kid@g.test", name="Kid", password_hash=sec.hash_password(PW))
        s.add(u)
        s.flush()
        s.add(Membership(school_id=1, user_id=u.user_id, role="parent"))
        s.commit()
    kid = TestClient(app)
    assert kid.post("/api/v1/auth/login", json=dict(email="kid@g.test", password=PW)).status_code == 200
    assert kid.get(M + "/assessments").status_code == 403
    assert kid.post(M + "/assessments", json=body(env), headers=H).status_code == 403
