"""PLAN 11.2 / 11.3: a brand-new school, with no demo data, from the platform owner to a teacher reading a student's prediction.

The PRD's acceptance sentence: "a teacher can open any Class 10 student and see, within 5 minutes of marks being published, the
subject range, risk, top three priority topics and the assessments behind each number."
Everything below goes through the HTTP API with real sign-ins, the same calls the web app makes.
"""
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.main import app
from app.models import User
from app.services import mailer
from tests.test_platform_schools import BODY, H, env, login  # noqa: F401  (the fixture: an owner and one other school)

pytestmark = pytest.mark.real_auth
STAFF_PW = "a-good-long-password"


def _ok(r, status=(200, 201, 202)):
    assert r.status_code in status, "%s %s -> %s %s" % (r.request.method, r.request.url.path, r.status_code, r.text[:300])
    return r.json()


def _token_in_last_email() -> str:
    return mailer.OUTBOX[-1].body.split("/invite/")[1].split()[0]


def _join(token: str) -> TestClient:
    c = TestClient(app)
    _ok(c.post("/api/v1/auth/accept-invitation", json=dict(token=token, password=STAFF_PW)))
    return c


@pytest.fixture()
def school(env):
    """Owner creates the school; its admin accepts the invitation, adds three Class 10 students and a Mathematics teacher."""
    client, Session = env
    login(client, "owner@x.test")
    _ok(client.post("/api/v1/platform/schools", json=BODY, headers=H))
    admin = _join(_token_in_last_email())
    class10 = next(c for c in _ok(admin.get("/api/v1/academics/classes"))["items"] if c["grade"] == 10)["id"]
    _ok(admin.post("/api/v1/academics/classes/%d/sections" % class10, json=dict(name="A"), headers=H))          # setup step 1: sections before students
    maths = next(s for s in _ok(admin.get("/api/v1/curriculum/classes/%d" % class10)) if s["name"] == "Mathematics")
    topics = [t for d in maths["domains"] for t in d["topics"]][:4]
    students = {n: _ok(admin.post("/api/v1/people/students", json=dict(class_id=class10, admission_no="R-%s" % n, name=n, section="A"), headers=H))["student_id"]
                for n in ("Strong", "Middle", "Weak")}
    _ok(admin.post("/api/v1/auth/invite", json=dict(email="tara@riverdale.test", name="Tara Iyer", role="teacher"), headers=H))
    teacher = _join(_token_in_last_email())
    with Session() as s:
        uid = s.scalar(select(User.user_id).where(User.email == "tara@riverdale.test"))
    _ok(admin.post("/api/v1/people/assignments", json=dict(user_id=uid, class_id=class10, subject_id=maths["id"]), headers=H))
    type_id = next(t for t in _ok(admin.get("/api/v1/assessment-types")) if t["name"] == "Class test")["id"]
    return dict(admin=admin, teacher=teacher, class10=class10, maths=maths, topics=topics, students=students, type_id=type_id, Session=Session)


def _publish_a_test(school, title, day, marks):
    """The teacher creates a 4-topic test, types the marks into the grid and publishes. Returns (assessment id, seconds the whole thing took)."""
    t, topics = school["teacher"], school["topics"]
    aid = _ok(t.post("/api/v1/marks/assessments", json=dict(class_id=school["class10"], subject_id=school["maths"]["id"], type_id=school["type_id"], title=title,
                                                            date=day, max_marks=20, topics=[dict(topic_id=x["id"], marks=5) for x in topics]), headers=H))["id"]
    cells = [dict(student_id=school["students"][n], topic_id=topics[j]["id"], marks=m) for n, ms in marks.items() for j, m in enumerate(ms)]
    _ok(t.put("/api/v1/marks/assessments/%d/sheet" % aid, json=dict(cells=cells, absent=[]), headers=H))
    started = time.time()
    job = _ok(t.post("/api/v1/marks/assessments/%d/publish" % aid, headers=H))["job_id"]
    return aid, job, started


MARKS_1 = {"Strong": [5, 5, 4, 5], "Middle": [3, 3, 3, 3], "Weak": [1, 4, 0, 1]}
MARKS_2 = {"Strong": [5, 4, 5, 5], "Middle": [3, 4, 3, 2], "Weak": [2, 4, 1, 1]}


def test_a_blank_school_reaches_a_prediction_the_teacher_can_read(school):
    t = school["teacher"]
    aid1, job1, started = _publish_a_test(school, "Unit test 1", "2026-08-10", MARKS_1)
    aid2, job2, _ = _publish_a_test(school, "Unit test 2", "2026-09-14", MARKS_2)
    assert _ok(t.get("/api/v1/jobs/%d" % job2))["status"] == "done"
    weak = school["students"]["Weak"]
    rep = _ok(t.get("/api/v1/students/%d/report" % weak))
    seconds = time.time() - started
    assert seconds < 300, "PRD: within 5 minutes of publishing (took %.1fs)" % seconds

    maths = next(s for s in rep["subjects"] if s["name"] == "Mathematics")
    p = maths["prediction"]
    assert 0 <= p["low"] <= p["P"] <= p["high"] <= 100                           # the subject range
    assert p["risk"] in ("Low", "Medium", "High") and p["confidence"] in ("Low", "Medium", "High")   # and its risk and confidence
    assert p["risk"] == "High"                                                           # ~35% so far, with little evidence: not safe
    top = [x for x in rep["priorities"] if x["subject"] == "Mathematics"]
    assert 1 <= len(top) <= 3 and [x["rank"] for x in top] == sorted(x["rank"] for x in top)        # top priority topics, best first
    assert top[0]["topic"] in {x["name"] for x in school["topics"]}
    # the assessments behind each number: both published tests are named, with their dates
    sources = {a["title"] for a in maths["points"]}
    assert {"Unit test 1", "Unit test 2"} <= sources


def test_a_strong_and_a_weak_student_are_told_apart(school):
    t = school["teacher"]
    _publish_a_test(school, "Unit test 1", "2026-08-10", MARKS_1)
    _publish_a_test(school, "Unit test 2", "2026-09-14", MARKS_2)
    got = {}
    for name, sid in school["students"].items():
        rep = _ok(t.get("/api/v1/students/%d/report" % sid))
        got[name] = next(s for s in rep["subjects"] if s["name"] == "Mathematics")["prediction"]["P"]
    assert got["Strong"] > got["Middle"] > got["Weak"]


def test_nothing_shows_before_publishing_and_other_schools_never_see_it(school):
    t = school["teacher"]
    weak = school["students"]["Weak"]
    # a draft with marks typed in changes no prediction
    aid = _ok(t.post("/api/v1/marks/assessments", json=dict(class_id=school["class10"], subject_id=school["maths"]["id"], type_id=school["type_id"], title="Draft",
                                                            date="2026-08-10", max_marks=20, topics=[dict(topic_id=x["id"], marks=5) for x in school["topics"]]), headers=H))["id"]
    _ok(t.put("/api/v1/marks/assessments/%d/sheet" % aid, json=dict(cells=[dict(student_id=weak, topic_id=school["topics"][0]["id"], marks=0)], absent=[]), headers=H))
    before = _ok(t.get("/api/v1/students/%d/report" % weak))
    maths_before = next((s for s in before["subjects"] if s["name"] == "Mathematics"), None)
    assert before["overall"] is None and (maths_before is None or (not maths_before.get("points") and maths_before.get("prediction") is None))
    # the other school's admin cannot open this school's student
    other = TestClient(app)
    assert other.post("/api/v1/auth/login", json=dict(email="admin@greenfield.test", password="correct-horse-battery")).status_code == 200
    assert other.get("/api/v1/students/%d/report" % weak).status_code in (403, 404)
