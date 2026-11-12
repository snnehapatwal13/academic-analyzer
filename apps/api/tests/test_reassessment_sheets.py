"""M4 step 6: reassessment sheets reuse the marks grid and close the improvement loop when published."""
from datetime import date

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app import db as dbmod
from app.models import Assessment, Intervention, MarkDraft, Recommendation, Score, Topic
from tests.test_api import ADMIN, STAFF, api  # noqa: F401  (the fixture: Student A with the PRD's data)
from tests.test_marks_assessments import M, H, client_as, env  # noqa: F401,F811

V = "/api/v1/marks"


def start_loop(c, i, names=("Probability", "Circles", "Electricity")):
    with sessionmaker(dbmod._engine)() as s:
        recs = {s.get(Topic, r.topic_id).name: r.rec_id for r in s.scalars(select(Recommendation).where(
            Recommendation.student_id == i["a"], Recommendation.status == "open", Recommendation.priority_rank.is_not(None)))}
    ivs = {}
    for name in names:
        ivs[name] = c.post("/interventions", json={"rec_id": recs[name], "start_date": "2027-01-12"}, headers=STAFF).json()["id"]
        c.patch("/interventions/%d" % ivs[name], json={"action": "start"}, headers=STAFF)
    return ivs


def complete(c, ivs):
    return {n: c.patch("/interventions/%d" % iid, json={"action": "complete"}, headers=STAFF).json()["reassessment_id"] for n, iid in ivs.items()}


def sheet_of(c, aid):
    return c.get(V + "/assessments/%d/sheet" % aid, headers=STAFF).json()


def enter(c, aid, marks):
    sh = sheet_of(c, aid)
    tid = sh["topics"][0]["topic_id"]
    return c.put(V + "/assessments/%d/sheet" % aid, json=dict(cells=[dict(student_id=sh["students"][0]["student_id"], topic_id=tid, marks=marks)]), headers=STAFF)


def test_completing_practice_creates_a_one_student_draft_sheet(api):
    c, i = api
    ivs = start_loop(c, i, ("Probability",))
    aid = complete(c, ivs)["Probability"]
    a = c.get(V + "/assessments/%d" % aid, headers=STAFF).json()
    assert (a["status"], a["type"], a["max_marks"], a["subject"], a["students"]) == ("draft", "Reassessment", 15, "Mathematics", 1)
    assert a["for_student"] == "Student A" and a["for_student_id"] == i["a"] and a["sections"] == ["A"] and a["editable"]
    assert [(t["name"], t["marks"]) for t in a["topics"]] == [("Probability", 15)]
    sh = sheet_of(c, aid)
    assert [r["name"] for r in sh["students"]] == ["Student A"] and sh["summary"]["cells"] == 1 and sh["locked"] is False       # only that student, not the class
    assert c.patch("/interventions/%d" % ivs["Probability"], json={"action": "result", "marks_obtained": 9, "max_marks": 15}, headers=STAFF).status_code == 200   # the old one-call path still works
    done = c.get(V + "/assessments/%d" % aid, headers=STAFF).json()
    assert done["status"] == "published" and done["published_at"] and not done["editable"]
    assert sheet_of(c, aid)["students"][0]["marks"][str(a["topics"][0]["topic_id"])] == 9 and sheet_of(c, aid)["locked"]       # and leaves a consistent, viewable sheet


def test_the_prd_loop_through_the_grid_gives_the_same_numbers_as_before(api):
    c, i = api
    before = {p["subject"]: p for p in c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"]}
    sheets = complete(c, start_loop(c, i))
    last = None
    for name, pct in (("Probability", 64), ("Circles", 70), ("Electricity", 63)):
        aid = sheets[name]
        assert enter(c, aid, round(15 * pct / 100, 2)).status_code == 200
        r = c.post(V + "/assessments/%d/publish" % aid, headers=STAFF)
        assert r.status_code == 200, r.text
        last = r.json()
        assert last["job_id"] is None and last["scores"] == 1 and last["loop"]["topic"] == name        # closed at once, no queued job
        assert last["loop"]["topic_after"] is not None and last["loop"]["after"]["predicted"] is not None
    after = {p["subject"]: p for p in c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"]}
    assert (after["Mathematics"]["low"], after["Mathematics"]["high"], after["Mathematics"]["risk"]) == (72, 80, "Low")        # the PRD's golden numbers
    assert (after["Science"]["low"], after["Science"]["high"], after["Science"]["risk"]) == (58, 72, "Medium")
    assert after["Mathematics"]["predicted"] != before["Mathematics"]["predicted"]
    lst = c.get("/interventions?class_id=%d" % i["cls"], headers=STAFF).json()
    assert [x["status"] for x in lst] == ["reassessed"] * 3
    with sessionmaker(dbmod._engine)() as s:
        ivs = s.scalars(select(Intervention)).all()
        assert all(iv.result and iv.result["topic_after"] is not None and iv.result["after"] for iv in ivs)
        assert {r.status for r in s.scalars(select(Recommendation).where(Recommendation.student_id == i["a"], Recommendation.status == "done"))} == {"done"}
    assert c.post(V + "/assessments/%d/publish" % sheets["Circles"], headers=STAFF).status_code == 409                          # cannot publish twice


def test_the_grid_enforces_the_topic_maximum_and_completeness(api):
    c, i = api
    aid = complete(c, start_loop(c, i, ("Circles",)))["Circles"]
    r = enter(c, aid, 16)
    assert r.status_code == 422 and "more than the 15 marks available" in r.json()["detail"]
    r = c.post(V + "/assessments/%d/publish" % aid, headers=STAFF)
    assert r.status_code == 409 and "Marks are missing for 1 student: Student A (1)" in r.json()["detail"]
    with sessionmaker(dbmod._engine)() as s:
        assert s.scalar(select(func.count()).select_from(Score).where(Score.assessment_id == aid)) == 0


def test_an_absent_student_cannot_be_published_so_the_practice_can_be_retried(api):
    c, i = api
    ivs = start_loop(c, i, ("Circles",))
    aid = complete(c, ivs)["Circles"]
    sid = sheet_of(c, aid)["students"][0]["student_id"]
    assert c.put(V + "/assessments/%d/sheet" % aid, json=dict(absent=[dict(student_id=sid, absent=True)]), headers=STAFF).status_code == 200
    r = c.post(V + "/assessments/%d/publish" % aid, headers=STAFF)
    assert r.status_code == 409 and "marked absent" in r.json()["detail"]
    assert c.get(V + "/assessments/%d" % aid, headers=STAFF).json()["status"] == "draft"                                       # still open
    assert c.put(V + "/assessments/%d/sheet" % aid, json=dict(absent=[dict(student_id=sid, absent=False)], cells=[dict(student_id=sid, topic_id=sheet_of(c, aid)["topics"][0]["topic_id"], marks=10)]),
                 headers=STAFF).status_code == 200
    assert c.post(V + "/assessments/%d/publish" % aid, headers=STAFF).status_code == 200                                       # sits it another day


def test_a_reassessment_sheet_cannot_be_deleted_or_retyped(api):
    c, i = api
    aid = complete(c, start_loop(c, i, ("Circles",)))["Circles"]
    r = c.delete(V + "/assessments/%d" % aid, headers=STAFF)
    assert r.status_code == 409 and "practice cycle" in r.json()["detail"]
    types = c.get("/assessment-types", headers=STAFF).json()
    other = next(t["id"] for t in types if t["name"] == "Unit test")
    r = c.patch(V + "/assessments/%d" % aid, json=dict(type_id=other), headers=STAFF)
    assert r.status_code == 422 and "keeps its type" in r.json()["detail"]
    assert c.patch(V + "/assessments/%d" % aid, json=dict(title="Retitled"), headers=STAFF).json()["title"] == "Retitled"        # other edits are fine


# ---------------------------------------------------- who can reach a reassessment
def test_only_the_teacher_of_that_students_section_reaches_the_sheet(env):
    from tests.test_marks_sheet import stu
    bela = stu(env, "Bela")                                                                                                       # section B
    with env.Session() as s:
        a = Assessment(school_id=1, class_id=env.cls, subject_id=env.subj["Mathematics"], type_id=env.types["Reassessment"], title="Reassessment · Polynomials",
                       date=date(2026, 10, 20), max_marks=15, plan=[[env.topics["Mathematics"][0], 15.0]], status="draft", sections=["B"], created_by="x", for_student_id=bela)
        s.add(a)
        s.commit()
        aid = a.assessment_id
    rao, sen, idle, admin = client_as("rao"), client_as("sen"), client_as("idle"), client_as("admin")
    sh = rao.get(M + "/assessments/%d/sheet" % aid).json()
    assert [r["name"] for r in sh["students"]] == ["Bela"]                                                                        # one student, not the whole section
    assert [r["name"] for r in admin.get(M + "/assessments/%d/sheet" % aid).json()["students"]] == ["Bela"]
    assert sen.get(M + "/assessments/%d/sheet" % aid).status_code == 403                                                          # sen teaches section A only
    assert idle.get(M + "/assessments/%d/sheet" % aid).status_code == 403
    assert sen.get(M + "/assessments").json()["total"] == 0 and rao.get(M + "/assessments").json()["total"] == 1
    assert rao.get(M + "/assessments").json()["items"][0]["for_student"] == "Bela"
    assert rao.put(M + "/assessments/%d/sheet" % aid, json=dict(cells=[dict(student_id=stu(env, "Asha"), topic_id=env.topics["Mathematics"][0], marks=3)]), headers=H).status_code == 422


def test_the_report_lists_practice_with_its_subject_and_the_result_once_reassessed(api):
    c, i = api
    ivs = start_loop(c, i, ("Circles",))
    row = c.get("/students/%d/report" % i["a"], headers=STAFF).json()["interventions"][0]
    assert (row["topic"], row["subject"], row["status"], row["result"]) == ("Circles", "Mathematics", "in_progress", None)
    aid = complete(c, ivs)["Circles"]
    enter(c, aid, 10.5)
    c.post(V + "/assessments/%d/publish" % aid, headers=STAFF)
    row = c.get("/students/%d/report" % i["a"], headers=STAFF).json()["interventions"][0]
    assert row["status"] == "reassessed" and row["result"]["topic_after"] is not None and row["result"]["after"]["low"] <= row["result"]["after"]["high"]
    listed = c.get("/interventions?class_id=%d" % i["cls"], headers=STAFF).json()[0]
    assert listed["result"] == row["result"]
