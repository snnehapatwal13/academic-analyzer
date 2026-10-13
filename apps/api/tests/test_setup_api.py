import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app import db as dbmod
from app.models import Domain, Subject, Topic
from tests.test_api import ADMIN, STAFF, api  # noqa: F401  (shared fixture)


def ids(c, headers=ADMIN):
    cls = c.get("/classes", headers=headers).json()[0]["class_id"]
    st = c.get("/structure?class_id=%d" % cls, headers=headers).json()
    return cls, st


def test_bundle_has_everything_the_ui_needs(api):
    c, i = api
    b = c.get("/classes/%d/bundle" % i["cls"], headers=ADMIN).json()
    assert {"class", "config", "types", "structure", "assessments", "students", "interventions", "requests", "jobs", "last_recompute"} <= set(b)
    assert len(b["students"]) == 6 and [s["name"] for s in b["structure"]] == ["Mathematics", "Science", "English", "Social Science"]
    a = next(s for s in b["students"] if s["student"]["name"] == "Student A")
    maths = next(s for s in a["subjects"] if s["name"] == "Mathematics")
    assert [(h["event"], h["low"], h["high"]) for h in maths["history"]][-1] == ("After Maths Pre-board", 68, 76)       # replayed with the rule
    assert [h["kind"] for h in maths["history"]] == ["assessment"] * 4
    assert all(t["rec_id"] for t in a["recommendations"]["topics"])                                                      # assignable
    assert a["overall"]["low"] == 67 and a["overall"]["high"] == 78 and round(a["overall"]["current"]) == 69
    kinds = {x["kind"] for x in b["assessments"]}
    assert kinds == {"synced"} and len(b["assessments"]) == 19
    assert b["config"]["version"] == 1 and len(b["config"]["settings"]["rules"]) == 6
    assert b["today"] == "2027-01-12"                                                                                     # two days after the last published exam


def test_student_bundle_is_scoped(api):
    c, i = api
    me = {"X-Role": "student", "X-School-Id": "1", "X-Student-Id": str(i["a"])}
    b = c.get("/students/%d/bundle" % i["a"], headers=me).json()
    assert len(b["students"]) == 1 and b["students"][0]["student"]["name"] == "Student A" and b["jobs"] == []
    assert c.get("/students/%d/bundle" % i["other"], headers=me).status_code == 403
    assert c.get("/classes/%d/bundle" % i["cls"], headers=me).status_code == 403


def test_structure_crud_and_history_guards(api):
    c, i = api
    cls, st = ids(c)
    sci = next(s for s in st if s["name"] == "Science")
    bio = next(d for d in sci["domains"] if d["name"] == "Biology")
    r = c.post("/topics", json={"domain_id": bio["id"], "name": "Sound", "exam_weight": 0.05}, headers=ADMIN)
    assert r.status_code == 201
    new_id = r.json()["id"]
    assert c.post("/topics", json={"domain_id": bio["id"], "name": "sound", "exam_weight": 0.05}, headers=ADMIN).status_code == 409   # duplicate name
    assert c.post("/topics", json={"domain_id": bio["id"], "name": "X", "exam_weight": 1.5}, headers=ADMIN).status_code == 422
    assert c.post("/topics", json={"domain_id": bio["id"], "name": "Sound2", "exam_weight": 0.05}, headers=STAFF).status_code == 403   # admin only
    with_marks = i["topic"]["Electricity"]
    assert c.delete("/topics/%d" % with_marks, headers=ADMIN).status_code == 409                                               # has marks
    assert c.delete("/topics/%d" % new_id, headers=ADMIN).status_code == 200
    d = c.post("/domains", json={"subject_id": sci["id"], "name": "Astronomy"}, headers=ADMIN)
    assert d.status_code == 201 and c.post("/domains", json={"subject_id": sci["id"], "name": "astronomy"}, headers=ADMIN).status_code == 409
    assert c.delete("/domains/%d" % bio["id"], headers=ADMIN).status_code == 409                                               # has topics
    assert c.delete("/domains/%d" % d.json()["id"], headers=ADMIN).status_code == 200
    r = c.put("/topics/%d" % i["topic"]["Circles"], json={"exam_weight": 0.20}, headers=ADMIN).json()
    assert r["job_id"]
    cfg = c.get("/config", headers=ADMIN).json()
    assert cfg["version"] == 2 and "Exam weight of Circles 0.15 -> 0.20" in cfg["history"][-1]["note"] and cfg["history"][-1]["by"] == "Principal"


def test_assessment_types_rules(api):
    c, i = api
    t = c.post("/assessment-types", json={"name": "Mock exam", "weight": 1.2}, headers=ADMIN)
    assert t.status_code == 201 and c.post("/assessment-types", json={"name": "mock EXAM", "weight": 1}, headers=ADMIN).status_code == 409
    tid = t.json()["id"]
    assert c.put("/assessment-types/%d" % tid, json={"weight": 2.0}, headers=ADMIN).json()["weight"] == 2.0
    assert c.delete("/assessment-types/%d" % tid, headers=ADMIN).status_code == 200
    types = {x["name"]: x for x in c.get("/assessment-types", headers=ADMIN).json()}
    assert types["Class test"]["used"] and not types["Quiz"]["used"] and types["Yearly"]["used"]
    assert c.delete("/assessment-types/%d" % types["Class test"]["id"], headers=ADMIN).status_code == 409                   # in use
    assert c.delete("/assessment-types/%d" % types["Reassessment"]["id"], headers=ADMIN).status_code == 409
    assert c.put("/assessment-types/%d" % types["Yearly"]["id"], json={"weight": 1}, headers=ADMIN).status_code == 409       # final exam
    assert c.put("/assessment-types/%d" % types["Quiz"]["id"], json={"weight": -1}, headers=ADMIN).status_code == 422
    # weight edits change results and are versioned
    before = {p["subject"]: p for p in c.get("/students/%d/predictions" % i["a"], headers=ADMIN).json()["predictions"]}["Mathematics"]
    r = c.put("/assessment-types/%d" % types["Pre-board"]["id"], json={"weight": 1.0}, headers=ADMIN).json()
    assert r["config_version"] > 1
    after = {p["subject"]: p for p in c.get("/students/%d/predictions" % i["a"], headers=ADMIN).json()["predictions"]}["Mathematics"]
    assert after["config_version"] == r["config_version"] and after["features"]["R"] != before["features"]["R"]


def test_planned_assessments(api):
    c, i = api
    cls, st = ids(c)
    sci = next(s for s in st if s["name"] == "Science")
    ct = next(t for t in c.get("/assessment-types", headers=ADMIN).json() if t["name"] == "Class test")
    cc = i["topic"]["Carbon Compounds"]
    body = dict(subject_id=sci["id"], type_id=ct["id"], title="Class Test 4", date="2027-01-20", max_marks=40, topics=[{"topic_id": cc, "marks": 40}])
    assert c.post("/assessments", json={**body, "max_marks": 30}, headers=ADMIN).status_code == 409                          # marks must sum to max
    assert c.post("/assessments", json={**body, "topics": []}, headers=ADMIN).status_code == 409
    assert c.post("/assessments", json={**body, "topics": [{"topic_id": i["topic"]["Circles"], "marks": 40}]}, headers=ADMIN).status_code == 409   # other subject
    r = c.post("/assessments", json=body, headers=ADMIN)
    assert r.status_code == 201
    aid = r.json()["id"]
    lst = {a["id"]: a for a in c.get("/assessments?class_id=%d" % cls, headers=ADMIN).json()}
    assert lst[aid]["kind"] == "planned" and lst[aid]["plan"] == [[cc, 40.0]] and lst[aid]["topics"] == [cc]
    assert c.put("/assessments/%d" % aid, json={"title": "Class Test 4 (moved)", "date": "2027-01-27"}, headers=ADMIN).json()["title"].endswith("(moved)")
    synced = next(a for a in lst.values() if a["kind"] == "synced")
    assert c.put("/assessments/%d" % synced["id"], json={"title": "x"}, headers=ADMIN).status_code == 409                    # ERP owns it
    assert c.delete("/assessments/%d" % synced["id"], headers=ADMIN).status_code == 409
    assert c.delete("/assessments/%d" % aid, headers=ADMIN).status_code == 200
    # planned assessments never feed the results
    q = c.get("/students/%d/predictions" % i["a"], headers=ADMIN).json()["predictions"]
    assert {p["subject"]: (p["low"], p["high"]) for p in q}["Science"] == (56, 70)


def test_rules_crud_and_switching_off_changes_recommendations(api):
    c, i = api
    rules = {r["id"]: r for r in c.get("/recommendation-rules", headers=ADMIN).json()}
    assert set(rules) == {"weak", "ni", "fluct", "decl", "cov", "str"}
    assert c.delete("/recommendation-rules/ni", headers=ADMIN).status_code == 409                                              # built-in
    new = c.post("/recommendation-rules", json={"condition": "Weak and Declining", "action": "Call parents", "load": "Once"}, headers=ADMIN)
    assert new.status_code == 201 and new.json()["id"] == "c1"
    assert c.put("/recommendation-rules/c1", json={"action": "Meet parents"}, headers=ADMIN).status_code == 200
    assert c.delete("/recommendation-rules/c1", headers=ADMIN).status_code == 200
    assert c.put("/recommendation-rules/nope", json={"on": False}, headers=ADMIN).status_code == 404
    r = c.put("/recommendation-rules/ni", json={"on": False}, headers=ADMIN)
    assert r.status_code == 200
    rep = c.get("/students/%d/report" % i["a"], headers=ADMIN).json()
    assert rep["recommendations"]["topics"] == []                                                                              # all three were 'ni'
    c.put("/recommendation-rules/ni", json={"on": True}, headers=ADMIN)
    assert len(c.get("/students/%d/report" % i["a"], headers=ADMIN).json()["recommendations"]["topics"]) == 3


def test_student_target_endpoint(api):
    c, i = api
    r = c.put("/students/%d/target" % i["a"], json={"target": 90}, headers=STAFF)
    assert r.status_code == 200
    m = next(p for p in c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"] if p["subject"] == "Mathematics")
    assert m["risk"] == "High" and c.get("/students/%d/report" % i["a"], headers=STAFF).json()["student"]["target"] == 90
    c.put("/students/%d/target" % i["a"], json={"target": None}, headers=STAFF)
    m = next(p for p in c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"] if p["subject"] == "Mathematics")
    assert m["risk"] == "Medium"
    assert c.put("/students/%d/target" % i["a"], json={"target": 150}, headers=STAFF).status_code == 422
    me = {"X-Role": "student", "X-School-Id": "1", "X-Student-Id": str(i["a"])}
    assert c.put("/students/%d/target" % i["a"], json={"target": 100}, headers=me).status_code == 403


def test_student_request_flow(api):
    c, i = api
    me = {"X-Role": "student", "X-School-Id": "1", "X-Student-Id": str(i["a"])}
    prob = i["topic"]["Probability"]
    assert c.post("/student-requests", json={"topic_id": prob, "kind": "nope"}, headers=me).status_code == 409
    assert c.post("/student-requests", json={"topic_id": i["topic"]["Surface Areas & Volumes"], "kind": "Help with this topic"}, headers=me).status_code == 409   # never assessed
    assert c.post("/student-requests", json={"topic_id": prob, "kind": "Help with this topic"}, headers=ADMIN).status_code == 403
    r = c.post("/student-requests", json={"topic_id": prob, "kind": "Help with this topic", "message": "Please help"}, headers=me)
    assert r.status_code == 201
    rid = r.json()["id"]
    assert [x["status"] for x in c.get("/student-requests", headers=me).json()] == ["pending"]
    assert c.patch("/student-requests/%d" % rid, json={"action": "approve"}, headers=me).status_code == 403
    assert c.patch("/student-requests/%d" % rid, json={"action": "decline"}, headers=ADMIN).status_code == 409                 # needs a reason
    ok = c.patch("/student-requests/%d" % rid, json={"action": "approve"}, headers=ADMIN)
    assert ok.status_code == 200 and ok.json()["status"] == "approved"
    assert c.patch("/student-requests/%d" % rid, json={"action": "approve"}, headers=ADMIN).status_code == 409                 # already decided
    ivs = c.get("/interventions", headers=ADMIN).json()
    assert [(x["topic"], x["status"]) for x in ivs] == [("Probability", "assigned")]
    # decline path
    r2 = c.post("/student-requests", json={"topic_id": i["topic"]["Circles"], "kind": "A short topic test"}, headers=me).json()["id"]
    d = c.patch("/student-requests/%d" % r2, json={"action": "decline", "reason": "Let's cover it in class"}, headers=ADMIN)
    assert d.json()["status"] == "declined"
    assert {x["status"]: x["reason"] for x in c.get("/student-requests", headers=me).json()}["declined"] == "Let's cover it in class"
    # a student cannot see someone else's requests
    other = {"X-Role": "student", "X-School-Id": "1", "X-Student-Id": str(i["other"])}
    assert c.get("/student-requests", headers=other).json() == []


def test_intervention_result_is_stored_for_the_tracker(api):
    c, i = api
    me = {"X-Role": "student", "X-School-Id": "1", "X-Student-Id": str(i["a"])}
    rid = c.post("/student-requests", json={"topic_id": i["topic"]["Probability"], "kind": "A short topic test"}, headers=me).json()["id"]
    c.patch("/student-requests/%d" % rid, json={"action": "approve"}, headers=ADMIN)
    iid = c.get("/interventions", headers=ADMIN).json()[0]["id"]
    for a in ("start", "complete"):
        assert c.patch("/interventions/%d" % iid, json={"action": a, "on": "2027-01-12"}, headers=ADMIN).status_code == 200
    c.patch("/interventions/%d" % iid, json={"action": "result", "marks_obtained": 9.6, "max_marks": 15}, headers=ADMIN)
    b = c.get("/classes/%d/bundle" % i["cls"], headers=ADMIN).json()
    iv = b["interventions"][0]
    assert iv["status"] == "reassessed" and iv["result"]["topic_after"] == 64.0 and iv["result"]["before"]["predicted"] == 72.4
    assert iv["result"]["after"]["predicted"] == pytest.approx(74.6, abs=0.05) and iv["result"]["shift"] == pytest.approx(2.2, abs=0.05)
    a = next(s for s in b["students"] if s["student"]["name"] == "Student A")
    maths = next(s for s in a["subjects"] if s["name"] == "Mathematics")
    assert maths["history"][-1]["kind"] == "reassessment" and maths["history"][-1]["P"] == pytest.approx(74.6, abs=0.05)
    assert any(x["kind"] == "reassessment" for x in b["assessments"])
    assert b["today"] == "2027-01-12"                                                                                     # a reassessment never moves the demo date
