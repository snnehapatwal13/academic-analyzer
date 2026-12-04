"""M2 step 3: subjects, domains, topics and exam weights."""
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
from app.models import AnalyticsConfig, Assessment, AssessmentType, Class, Membership, School, Score, Student, Subject, TeacherAssignment, Topic, User
from app.services.board_templates import TEMPLATES, clone_template_to_school
from app.services.jobs import JobRunner, set_runner

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
C = "/api/v1/curriculum"


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    set_runner(JobRunner(synchronous=True))          # recompute jobs run inline: the in-memory test database is not shared with a thread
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
        clone_template_to_school(s, 1, "CBSE", grade=10, academic_year="2026-27", school_name="Greenfield")
        clone_template_to_school(s, 2, "CBSE", grade=10, academic_year="2026-27", school_name="Lakeview")
        s.commit()
    yield Session
    set_runner(None)


def client_as(email):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


def class_id(Session, school=1):
    with Session() as s:
        return s.scalar(select(Class.class_id).where(Class.school_id == school))


def tree(c, cid, **q):
    return {s["name"]: s for s in c.get("%s/classes/%d" % (C, cid), params=q).json()}


def test_every_board_template_totals_exactly_100_percent():
    for board, grades in TEMPLATES.items():
        for grade, template in grades.items():
            for subject, domains in template.items():
                total = sum(w for topics in domains.values() for _, w in topics)
                assert abs(total - 1.0) < 1e-9, (board, grade, subject, total)


def test_tree_shows_weights_status(env):
    c = client_as("admin@g.test")
    t = tree(c, class_id(env))
    assert set(t) == {"Mathematics", "Science", "English", "Social Science"}
    assert all(s["weights_ok"] and s["problem"] is None for s in t.values())
    assert t["Mathematics"]["weight_total"] == 1.0 and t["Mathematics"]["topics"] == 9


def test_adding_a_topic_flags_the_subject_until_weights_are_rebalanced(env):
    c = client_as("admin@g.test")
    cid = class_id(env)
    maths = tree(c, cid)["Mathematics"]
    dom = maths["domains"][0]["id"]
    assert c.post("/api/v1/topics", json=dict(domain_id=dom, name="Matrices", exam_weight=0.1), headers=H).status_code == 201
    m = tree(c, cid)["Mathematics"]
    assert not m["weights_ok"] and "110.0%" in m["problem"]
    ids = [t["id"] for d in m["domains"] for t in d["topics"]]
    new = {i: 1 / len(ids) for i in ids}
    r = c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=new), headers=H)
    assert r.status_code == 200 and 0 < r.json()["changed"] <= len(ids)   # topics already at the new share are not counted
    assert tree(c, cid)["Mathematics"]["weights_ok"]


@pytest.mark.parametrize("scale,message", [(0.9, "90.0%"), (1.1, "110.0%")])
def test_saving_weights_that_do_not_total_100_is_refused(env, scale, message):
    c = client_as("admin@g.test")
    m = tree(c, class_id(env))["Mathematics"]
    weights = {t["id"]: t["exam_weight"] * scale for d in m["domains"] for t in d["topics"]}
    r = c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=weights), headers=H)
    assert r.status_code == 422 and message in r.json()["detail"]
    assert tree(c, class_id(env))["Mathematics"]["weight_total"] == 1.0                      # nothing was saved


def test_saving_weights_must_name_every_active_topic(env):
    c = client_as("admin@g.test")
    m = tree(c, class_id(env))["Mathematics"]
    ids = [t["id"] for d in m["domains"] for t in d["topics"]]
    partial = {i: 1 / (len(ids) - 1) for i in ids[1:]}
    assert c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=partial), headers=H).status_code == 422
    other_school = {i: 1 / len(ids) for i in ids[:-1]}
    other_school[999999] = 1 / len(ids)
    assert c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=other_school), headers=H).status_code == 422
    bad = {i: 1.0 for i in ids}
    assert c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=bad), headers=H).status_code == 422


def test_weight_change_saves_a_settings_version_naming_who_and_what(env):
    c = client_as("admin@g.test")
    m = tree(c, class_id(env))["Mathematics"]
    ids = [t["id"] for d in m["domains"] for t in d["topics"]]
    w = {t["id"]: t["exam_weight"] for d in m["domains"] for t in d["topics"]}
    w[ids[0]] += 0.05
    w[ids[1]] -= 0.05
    assert c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=w), headers=H).status_code == 200
    with env() as s:
        latest = s.scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == 1).order_by(AnalyticsConfig.version.desc())).first()
        assert latest.created_by == "admin" and "Mathematics exam weights" in latest.note and "Polynomials 10%->15%" in latest.note
    n = len(list(env().scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == 1))))
    c.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights=w), headers=H)             # same numbers again: no new version
    assert len(list(env().scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == 1)))) == n


def _add_marks(Session, topic_id):
    with Session() as s:
        cid = s.scalar(select(Class.class_id).where(Class.school_id == 1))
        t = s.get(Topic, topic_id)
        sub_id = s.scalar(select(Subject.subject_id).where(Subject.class_id == cid, Subject.name == "Mathematics"))
        st = Student(school_id=1, erp_student_ref="r", name="Asha")
        s.add(st)
        s.flush()
        ty = s.scalar(select(AssessmentType).where(AssessmentType.school_id == 1))
        a = Assessment(school_id=1, class_id=cid, subject_id=sub_id, type_id=ty.type_id, title="UT1", date=date(2026, 7, 1), max_marks=20)
        s.add(a)
        s.flush()
        s.add(Score(school_id=1, student_id=st.student_id, assessment_id=a.assessment_id, topic_id=t.topic_id, marks_obtained=5, max_marks=10))
        s.commit()


def test_topic_with_marks_cannot_be_deleted_but_can_be_archived_and_restored(env):
    c = client_as("admin@g.test")
    cid = class_id(env)
    m = tree(c, cid)["Mathematics"]
    topic = m["domains"][0]["topics"][0]
    _add_marks(env, topic["id"])
    assert tree(c, cid)["Mathematics"]["domains"][0]["topics"][0]["has_marks"]
    r = c.delete("/api/v1/topics/%d" % topic["id"], headers=H)
    assert r.status_code == 409 and "already has marks" in r.json()["detail"]
    # archiving is allowed and takes the weight out of the total
    assert c.patch("%s/topics/%d" % (C, topic["id"]), json=dict(is_active=False), headers=H).status_code == 200
    after = tree(c, cid)["Mathematics"]
    assert not after["weights_ok"] and after["topics"] == 8 and topic["id"] not in [t["id"] for d in after["domains"] for t in d["topics"]]
    archived = tree(c, cid, include_archived=True)["Mathematics"]
    assert topic["id"] in [t["id"] for d in archived["domains"] for t in d["topics"]]
    with env() as s:
        assert s.get(Topic, topic["id"]) is not None and s.scalar(select(Score).where(Score.topic_id == topic["id"])) is not None
    assert c.patch("%s/topics/%d" % (C, topic["id"]), json=dict(is_active=True), headers=H).status_code == 200
    assert tree(c, cid)["Mathematics"]["weights_ok"]


def test_subject_crud_and_rules(env):
    c = client_as("admin@g.test")
    cid = class_id(env)
    r = c.post("%s/classes/%d/subjects" % (C, cid), json=dict(name="Hindi", final_max_marks=80), headers=H)
    assert r.status_code == 201
    sid = r.json()["id"]
    new = tree(c, cid)["Hindi"]
    assert new["final_max_marks"] == 80 and not new["weights_ok"] and "exam weights" in new["problem"]       # empty: not complete
    assert c.post("%s/classes/%d/subjects" % (C, cid), json=dict(name="hindi"), headers=H).status_code == 409
    assert c.post("%s/classes/%d/subjects" % (C, cid), json=dict(name="  "), headers=H).status_code == 422
    assert c.patch("%s/subjects/%d" % (C, sid), json=dict(name="Hindi B", final_max_marks=100), headers=H).json()["name"] == "Hindi B"
    assert c.patch("%s/subjects/%d" % (C, sid), json=dict(name="Mathematics"), headers=H).status_code == 409
    assert c.delete("%s/subjects/%d" % (C, sid), headers=H).status_code == 200
    assert "Hindi B" not in tree(c, cid)


def test_subject_with_marks_cannot_be_deleted_and_empty_subject_takes_its_topics_with_it(env):
    c = client_as("admin@g.test")
    cid = class_id(env)
    t = tree(c, cid)
    _add_marks(env, t["Mathematics"]["domains"][0]["topics"][0]["id"])
    assert c.delete("%s/subjects/%d" % (C, t["Mathematics"]["id"]), headers=H).status_code == 409
    assert c.delete("%s/subjects/%d" % (C, t["Science"]["id"]), headers=H).status_code == 200
    with env() as s:
        assert s.scalar(select(Topic).where(Topic.name == "Electricity", Topic.school_id == 1)) is None
        assert s.scalar(select(Topic).where(Topic.name == "Electricity", Topic.school_id == 2)) is not None       # the other school keeps its copy


def test_rename_domain_and_topic(env):
    c = client_as("admin@g.test")
    cid = class_id(env)
    m = tree(c, cid)["Mathematics"]
    dom, top = m["domains"][0], m["domains"][0]["topics"][0]
    assert c.patch("%s/domains/%d" % (C, dom["id"]), json=dict(name="Algebra I"), headers=H).json()["name"] == "Algebra I"
    assert c.patch("%s/domains/%d" % (C, dom["id"]), json=dict(name="geometry"), headers=H).status_code == 409
    assert c.patch("%s/topics/%d" % (C, top["id"]), json=dict(name="Polynomials & Roots"), headers=H).status_code == 200
    assert c.patch("%s/topics/%d" % (C, top["id"]), json=dict(name="circles"), headers=H).status_code == 409
    assert c.patch("%s/topics/%d" % (C, top["id"]), json=dict(name=" "), headers=H).status_code == 422


def test_roles_and_school_isolation(env):
    admin, teacher, other = client_as("admin@g.test"), client_as("teacher@g.test"), client_as("admin@l.test")
    cid = class_id(env)
    m = tree(admin, cid)["Mathematics"]
    assert teacher.get("%s/classes/%d" % (C, cid)).status_code == 403                          # a teacher with no assignment cannot open the class
    with env() as s:
        tid = s.scalar(select(User.user_id).where(User.email == "teacher@g.test"))
        s.add(TeacherAssignment(school_id=1, user_id=tid, class_id=cid))
        s.commit()
    assert teacher.get("%s/classes/%d" % (C, cid)).status_code == 200                          # once assigned, they can read it
    assert teacher.post("%s/classes/%d/subjects" % (C, cid), json=dict(name="Art"), headers=H).status_code == 403
    assert teacher.put("%s/subjects/%d/weights" % (C, m["id"]), json=dict(weights={}), headers=H).status_code == 403
    assert TestClient(app).get("%s/classes/%d" % (C, cid)).status_code == 401
    assert other.get("%s/classes/%d" % (C, cid)).status_code == 404                          # another school's class
    assert other.patch("%s/subjects/%d" % (C, m["id"]), json=dict(name="X"), headers=H).status_code == 404
    assert other.delete("%s/subjects/%d" % (C, m["id"]), headers=H).status_code == 404
    assert other.patch("%s/topics/%d" % (C, m["domains"][0]["topics"][0]["id"]), json=dict(is_active=False), headers=H).status_code == 404


def test_common_subjects_and_bulk_teachers(env):
    c = client_as("admin@g.test")
    names = c.get(C + "/common-subjects").json()
    assert "Hindi" in names and "English" in names
    cid = class_id(env)
    r = c.post(f"{C}/classes/{cid}/subjects/common", json={"names": ["Hindi", "English"]}, headers=H)
    assert r.status_code == 201 and "Hindi" in r.json()["added"] and "English" in r.json()["skipped"]
    assert c.post(f"{C}/classes/{cid}/subjects/common", json={"names": ["Nope"]}, headers=H).status_code == 422
    csv = "name,email\nMeena Iyer,meena@g.test\nBad,not-an-email\nDup,meena@g.test\n"
    p = c.post("/api/v1/people/teachers/import/preview", json={"csv": csv}, headers=H).json()
    assert p["counts"] == dict(invite=1, error=2) and not p["sent"]
    s = c.post("/api/v1/people/teachers/import/send", json={"csv": csv}, headers=H).json()
    assert s["counts"]["invite"] == 1 and s["sent"]


def test_school_can_add_its_own_subject_to_the_ready_made_list(env):
    c = client_as("admin@g.test")
    cid = class_id(env)
    assert "Robotics" not in c.get(C + "/common-subjects").json()
    r = c.post(C + "/subject-list", json=dict(name="  Robotics "), headers=H)
    assert r.status_code == 201 and r.json()["name"] == "Robotics"
    assert "Robotics" in c.get(C + "/common-subjects").json()
    assert c.post(C + "/subject-list", json=dict(name="robotics"), headers=H).status_code == 409        # no duplicates
    assert c.post(C + "/subject-list", json=dict(name="Science"), headers=H).status_code == 409         # already built in
    assert c.post(C + "/subject-list", json=dict(name="  "), headers=H).status_code == 422
    assert c.post("%s/classes/%d/subjects/common" % (C, cid), json=dict(names=["Robotics"]), headers=H).json()["added"] == ["Robotics"]
    custom = [x for x in c.get(C + "/subject-list").json() if x["custom"]]
    assert [x["name"] for x in custom] == ["Robotics"]
    rid = next(x["id"] for x in custom if x["name"] == "Robotics")
    assert c.delete("%s/subject-list/%d" % (C, rid), headers=H).status_code == 204
    assert "Robotics" not in c.get(C + "/common-subjects").json()
