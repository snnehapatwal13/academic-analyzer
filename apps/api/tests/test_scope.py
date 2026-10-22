"""M3 step 4: teachers see only their assigned classes (and sections); parents only their children; students only themselves."""
from datetime import date, datetime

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
from app.models import (Class, Enrolment, Guardian, Intervention, Membership, PredictionRecord, Recommendation, School, Section, Student, StudentRequest,
                        TeacherAssignment, Topic, User)
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
V = "/api/v1"


@pytest.fixture()
def env(monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    Session = sessionmaker(engine, expire_on_commit=False)
    e = type("Env", (), {})()
    with Session() as s:
        s.add(School(school_id=1, name="Greenfield", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        for g in (9, 10):
            clone_template_to_school(s, 1, "CBSE", grade=g, academic_year="2026-27", school_name="x")
        e.cls = {c.grade: c.class_id for c in s.scalars(select(Class))}
        e.sec = {}
        for g, cid in e.cls.items():
            for n in ("A", "B"):
                x = Section(school_id=1, class_id=cid, name=n)
                s.add(x)
                s.flush()
                e.sec[(g, n)] = x.section_id
        people = {}
        for name, g, section in (("Asha", 10, "A"), ("Bela", 10, "B"), ("Chitra", 10, "A"), ("Dev", 9, "A")):
            st = Student(school_id=1, erp_student_ref=name, name=name, admission_no=name[:2].upper())
            s.add(st)
            s.flush()
            s.add(Enrolment(school_id=1, student_id=st.student_id, class_id=e.cls[g], section=section, academic_year="2026-27"))
            people[name] = st.student_id
        e.stu = people
        users = {}
        for key, role in (("admin", "school_admin"), ("rao", "teacher"), ("sen", "teacher"), ("idle", "teacher"), ("nine", "teacher"), ("mum", "parent"), ("asha", "student")):
            u = User(email="%s@g.test" % key, name=key.title(), password_hash=sec.hash_password(PW))
            s.add(u)
            s.flush()
            s.add(Membership(school_id=1, user_id=u.user_id, role=role, student_id=people["Asha"] if key == "asha" else None))
            users[key] = u.user_id
        e.users = users
        for key, g, section in (("rao", 10, None), ("sen", 10, "A"), ("nine", 9, None)):
            s.add(TeacherAssignment(school_id=1, user_id=users[key], class_id=e.cls[g], section_id=e.sec[(g, section)] if section else None))
        s.add(Guardian(school_id=1, user_id=users["mum"], student_id=people["Asha"], relationship="mother"))
        s.add(Guardian(school_id=1, user_id=users["mum"], student_id=people["Dev"], relationship="mother"))
        topic = s.scalar(select(Topic))
        e.rec, e.iv, e.req = {}, {}, {}
        for name, sid in people.items():
            p = PredictionRecord(school_id=1, student_id=sid, subject_id=None, predicted=60 + len(name), low=50, high=70, confidence="Medium", risk="Medium",
                                 factors={}, as_of=datetime(2026, 10, 1), config_version=1)
            s.add(p)
            s.flush()
            r = Recommendation(school_id=1, student_id=sid, topic_id=topic.topic_id, pred_id=p.pred_id, priority_rank=1, priority_score=5.0, action_type="weak",
                               status="open", as_of=datetime(2026, 10, 1))
            s.add(r)
            s.flush()
            e.rec[name] = r.rec_id
            i = Intervention(school_id=1, rec_id=r.rec_id, student_id=sid, assigned_by="x", status="assigned")
            s.add(i)
            q = StudentRequest(school_id=1, student_id=sid, topic_id=topic.topic_id, kind="Help with this topic")
            s.add(q)
            s.flush()
            e.iv[name], e.req[name] = i.intervention_id, q.request_id
        s.commit()
    e.Session = Session
    yield e


def client_as(key):
    c = TestClient(app)
    assert c.post(V + "/auth/login", json=dict(email="%s@g.test" % key, password=PW)).status_code == 200
    return c


def names(rows, key="name"):
    return sorted(r[key] for r in rows)


def test_class_lists_follow_assignments(env):
    grades = lambda c, path: sorted(x["grade"] for x in (c.get(V + path).json()["items"] if "academics" in path else c.get(V + path).json()))  # noqa: E731
    assert grades(client_as("admin"), "/classes") == [9, 10]
    assert grades(client_as("rao"), "/classes") == [10] and grades(client_as("sen"), "/classes") == [10]
    assert grades(client_as("nine"), "/classes") == [9]
    assert grades(client_as("idle"), "/classes") == []
    assert grades(client_as("rao"), "/academics/classes") == [10] and grades(client_as("idle"), "/academics/classes") == []
    assert client_as("admin").get(V + "/academics/classes").json()["total"] == 2


@pytest.mark.parametrize("path", ["/classes/{c}/summary", "/classes/{c}/risk-queue", "/classes/{c}/students", "/classes/{c}/bundle", "/structure?class_id={c}",
                                  "/assessments?class_id={c}", "/curriculum/classes/{c}", "/academics/classes/{c}/sections", "/settings/targets?class_id={c}",
                                  "/interventions?class_id={c}"])
def test_a_teacher_cannot_open_a_class_they_are_not_assigned_to(env, path):
    rao, idle, admin = client_as("rao"), client_as("idle"), client_as("admin")
    p9, p10 = path.format(c=env.cls[9]), path.format(c=env.cls[10])
    assert rao.get(V + p9).status_code == 403 and "not assigned" in rao.get(V + p9).json()["detail"]
    assert idle.get(V + p10).status_code == 403
    assert rao.get(V + p10).status_code == 200 and admin.get(V + p9).status_code == 200


def test_heatmap_scope(env):
    sub = client_as("admin").get(V + "/curriculum/classes/%d" % env.cls[10]).json()[0]["id"]
    assert client_as("rao").get(V + "/classes/%d/topic-heatmap" % env.cls[9], params=dict(subject_id=sub)).status_code == 403
    rows = client_as("sen").get(V + "/classes/%d/topic-heatmap" % env.cls[10], params=dict(subject_id=sub)).json()["students"]
    assert names(rows) == ["Asha", "Chitra"]


def test_a_section_limited_teacher_sees_only_that_section(env):
    rao, sen, admin = client_as("rao"), client_as("sen"), client_as("admin")
    c = env.cls[10]
    assert names(admin.get(V + "/classes/%d/students" % c).json()) == ["Asha", "Bela", "Chitra"]
    assert names(rao.get(V + "/classes/%d/students" % c).json()) == ["Asha", "Bela", "Chitra"]            # whole-class assignment
    assert names(sen.get(V + "/classes/%d/students" % c).json()) == ["Asha", "Chitra"]                    # section A only
    assert sen.get(V + "/classes/%d/summary" % c).json()["students"] == 2
    assert admin.get(V + "/classes/%d/summary" % c).json()["students"] == 3
    assert names(sen.get(V + "/classes/%d/risk-queue" % c).json()["queue"]) == ["Asha", "Chitra"]
    assert names(admin.get(V + "/classes/%d/risk-queue" % c).json()["queue"]) == ["Asha", "Bela", "Chitra"]
    bundle = sen.get(V + "/classes/%d/bundle" % c).json()
    assert sorted(x["student"]["name"] for x in bundle["students"]) == ["Asha", "Chitra"]
    assert {i["student"] for i in bundle["interventions"]} == {"Asha", "Chitra"}
    assert {r["student"] for r in bundle["requests"]} == {"Asha", "Chitra"}
    assert names(sen.get(V + "/settings/targets", params=dict(class_id=c)).json()["items"]) == ["Asha", "Chitra"]
    assert names(sen.get(V + "/people/students").json()["items"]) == ["Asha", "Chitra"]
    assert names(admin.get(V + "/people/students").json()["items"]) == ["Asha", "Bela", "Chitra", "Dev"]
    assert names(rao.get(V + "/people/students").json()["items"]) == ["Asha", "Bela", "Chitra"]
    assert client_as("idle").get(V + "/people/students").json()["total"] == 0


def test_two_assignments_in_one_class_combine(env):
    with env.Session() as s:
        s.add(TeacherAssignment(school_id=1, user_id=env.users["sen"], class_id=env.cls[10], section_id=env.sec[(10, "B")]))
        s.commit()
    assert names(client_as("sen").get(V + "/classes/%d/students" % env.cls[10]).json()) == ["Asha", "Bela", "Chitra"]


def test_student_level_endpoints_for_teachers(env):
    rao, sen, admin = client_as("rao"), client_as("sen"), client_as("admin")
    s = env.stu
    for path in ("/students/{}/report", "/students/{}/performance", "/students/{}/predictions", "/students/{}/bundle"):
        assert rao.get(V + path.format(s["Asha"])).status_code == 200, path
        assert rao.get(V + path.format(s["Dev"])).status_code == 403, path                                 # class 9: not rao's
        assert sen.get(V + path.format(s["Bela"])).status_code == 403, path                                # section B: not sen's
        assert sen.get(V + path.format(s["Asha"])).status_code == 200, path
        assert admin.get(V + path.format(s["Dev"])).status_code == 200, path
    assert rao.put(V + "/students/%d/target" % s["Dev"], json=dict(target=90), headers=H).status_code == 403
    assert rao.put(V + "/students/%d/target" % s["Asha"], json=dict(target=90), headers=H).status_code == 200
    assert rao.post(V + "/students/%d/what-if" % s["Dev"], json=dict(subject_id=1, scenario="plus10"), headers=H).status_code == 403


def test_interventions_and_requests_are_scoped(env):
    rao, sen, admin = client_as("rao"), client_as("sen"), client_as("admin")
    assert {i["student"] for i in admin.get(V + "/interventions").json()} == {"Asha", "Bela", "Chitra", "Dev"}
    assert {i["student"] for i in rao.get(V + "/interventions").json()} == {"Asha", "Bela", "Chitra"}
    assert {i["student"] for i in sen.get(V + "/interventions").json()} == {"Asha", "Chitra"}
    assert rao.post(V + "/interventions", json=dict(rec_id=env.rec["Dev"]), headers=H).status_code == 403
    assert sen.post(V + "/interventions", json=dict(rec_id=env.rec["Bela"]), headers=H).status_code == 403
    assert rao.patch(V + "/interventions/%d" % env.iv["Dev"], json=dict(action="start"), headers=H).status_code == 403
    assert rao.patch(V + "/interventions/%d" % env.iv["Asha"], json=dict(action="start"), headers=H).status_code == 200
    assert {r["student"] for r in admin.get(V + "/student-requests").json()} == {"Asha", "Bela", "Chitra", "Dev"}
    assert {r["student"] for r in rao.get(V + "/student-requests").json()} == {"Asha", "Bela", "Chitra"}
    assert {r["student"] for r in sen.get(V + "/student-requests").json()} == {"Asha", "Chitra"}
    assert rao.patch(V + "/student-requests/%d" % env.req["Dev"], json=dict(action="decline", reason="x"), headers=H).status_code == 403
    assert sen.patch(V + "/student-requests/%d" % env.req["Bela"], json=dict(action="decline", reason="x"), headers=H).status_code == 403
    assert rao.patch(V + "/student-requests/%d" % env.req["Asha"], json=dict(action="decline", reason="x"), headers=H).status_code == 200


def test_recompute_is_limited_for_teachers(env):
    rao, admin = client_as("rao"), client_as("admin")
    assert rao.post(V + "/recompute", json=dict(), headers=H).status_code == 403                            # whole school: admins only
    assert rao.post(V + "/recompute", json=dict(student_ids=[env.stu["Dev"]]), headers=H).status_code == 403
    assert rao.post(V + "/recompute", json=dict(student_ids=[env.stu["Asha"]]), headers=H).status_code == 202
    assert admin.post(V + "/recompute", json=dict(), headers=H).status_code == 202


def test_parent_sees_only_her_children_even_with_no_child_selected(env):
    mum = client_as("mum")
    s = env.stu
    assert mum.get(V + "/students/%d/report" % s["Asha"]).status_code == 200 and mum.get(V + "/students/%d/report" % s["Dev"]).status_code == 200
    assert mum.get(V + "/students/%d/report" % s["Bela"]).status_code == 403
    assert mum.get(V + "/students/%d/bundle" % s["Bela"]).status_code == 403
    # two children and no X-Student-Id: she must see her children's requests, never the whole school's
    assert {r["student"] for r in mum.get(V + "/student-requests").json()} == {"Asha", "Dev"}
    assert {r["student"] for r in mum.get(V + "/student-requests", headers={"X-Student-Id": str(s["Asha"])}).json()} == {"Asha"}
    assert mum.get(V + "/student-requests", headers={"X-Student-Id": str(s["Bela"])}).status_code == 403
    for path in ("/classes", "/interventions", "/people/students", "/settings/thresholds", "/academics/classes"):
        assert mum.get(V + path).status_code == 403, path                                                   # staff-only areas
    assert mum.put(V + "/students/%d/target" % s["Asha"], json=dict(target=90), headers=H).status_code == 403


def test_student_sees_only_themselves(env):
    kid = client_as("asha")
    s = env.stu
    assert kid.get(V + "/students/%d/report" % s["Asha"]).status_code == 200
    assert kid.get(V + "/students/%d/report" % s["Bela"]).status_code == 403
    assert {r["student"] for r in kid.get(V + "/student-requests").json()} == {"Asha"}
    assert kid.get(V + "/classes/%d/students" % env.cls[10]).status_code == 403
    assert kid.get(V + "/classes").status_code == 403


def test_idle_teacher_with_no_assignments_sees_nothing(env):
    idle = client_as("idle")
    assert idle.get(V + "/classes").json() == []
    assert idle.get(V + "/interventions").json() == []
    assert idle.get(V + "/student-requests").json() == []
    assert idle.get(V + "/students/%d/report" % env.stu["Asha"]).status_code == 403
    assert idle.get(V + "/people/my-assignments").json() == []
