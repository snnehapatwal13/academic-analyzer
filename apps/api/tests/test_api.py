import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app.db import init_db, make_engine
from app.main import app
from app.models import Class, Student, Subject, Topic
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from app.services.jobs import JobRunner, set_runner
from app.services.pipeline import run_school
from scripts.demo_data import build_rows, write_csvs

STAFF = {"X-Role": "teacher", "X-School-Id": "1", "X-User": "Kavita Rao"}
ADMIN = {"X-Role": "admin", "X-School-Id": "1", "X-User": "Principal"}


@pytest.fixture()
def api(tmp_path, monkeypatch):
    engine = make_engine("sqlite://", ) if False else __import__("sqlalchemy").create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    set_runner(JobRunner(synchronous=True))
    write_csvs(tmp_path / "erp", build_rows(n_random=5))
    monkeypatch.setenv("ERP_DIR", str(tmp_path / "erp"))
    with sessionmaker(engine)() as s:
        clone_template_to_school(s, 1, "CBSE")
        clone_template_to_school(s, 2, "CBSE")
        sync_school(s, 1, CsvErpSource(tmp_path / "erp"))
        s.commit()
        run_school(s, 1)
        s.commit()
        ids = dict(a=s.scalar(select(Student).where(Student.erp_student_ref == "STU-A")).student_id,
                   other=s.scalar(select(Student).where(Student.erp_student_ref == "STU-001")).student_id,
                   cls=s.scalar(select(Class).where(Class.school_id == 1)).class_id,
                   maths=s.scalar(select(Subject).where(Subject.name == "Mathematics")).subject_id,
                   sci=s.scalar(select(Subject).where(Subject.name == "Science")).subject_id,
                   topic={t.name: t.topic_id for t in s.scalars(select(Topic).where(Topic.school_id == 1))})
    client = TestClient(app)
    yield client, ids
    set_runner(None)


def test_health_and_me(api):
    c, _ = api
    assert c.get("/health").json()["status"] == "ok"
    assert c.get("/me", headers=STAFF).json()["role"] == "teacher"


def test_predictions_match_prd_and_carry_as_of_and_config_version(api):
    c, i = api
    r = c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()
    assert r["config_version"] == 1 and r["as_of"] and "Estimates, not promises" in r["note"]
    by = {p["subject"]: p for p in r["predictions"]}
    m = by["Mathematics"]
    assert (m["predicted"], m["low"], m["high"], m["confidence"], m["risk"]) == (72.4, 68, 76, "Moderate", "Medium")
    assert len(m["factors"]) == 3 and m["features"]["coverage"] == 85.0
    assert (by["Science"]["low"], by["Science"]["high"]) == (56, 70) and "Overall" in by


def test_performance_levels_and_assessments_behind_each_number(api):
    c, i = api
    r = c.get("/students/%d/performance?level=topic" % i["a"], headers=STAFF).json()
    prob = next(x for x in r["records"] if x["name"] == "Probability")
    assert prob["pct"] == pytest.approx(42, abs=0.01) and prob["band"] == "Needs improvement" and prob["trend"] == "Stable" and len(prob["assessments"]) == 5
    subj = c.get("/students/%d/performance?level=subject" % i["a"], headers=STAFF).json()["records"]
    assert {x["name"] for x in subj} == {"Mathematics", "Science", "English", "Social Science"}
    assert c.get("/students/%d/performance?level=bogus" % i["a"], headers=STAFF).status_code == 422


def test_report_drilldown(api):
    c, i = api
    r = c.get("/students/%d/report" % i["a"], headers=STAFF).json()
    maths = next(s for s in r["subjects"] if s["name"] == "Mathematics")
    assert maths["H"] == 65.4 and maths["R"] == 68.8 and maths["slope"] == 5.1 and len(maths["points"]) == 5
    assert [p["in_recent"] for p in maths["points"]] == [False, False, True, True, True]
    dom = {d["name"]: d for d in maths["domains"]}
    assert dom["Algebra"]["band"] == "Strong" and dom["Statistics & Probability"]["risk"] in ("High", "Medium")
    assert dom["Mensuration"]["assessed"] is False
    circles = next(t for d in maths["domains"] for t in d["topics"] if t["name"] == "Circles")
    assert circles["trend"] == "Declining" and len(circles["points"]) == 5
    assert [(p["topic"], round(p["score"], 1)) for p in r["priorities"]] == [("Electricity", 3.6), ("Probability", 3.3), ("Circles", 3.2)]
    assert [t["topic"] for t in r["recommendations"]["topics"]] == ["Electricity", "Probability", "Circles"]


def test_risk_queue_orders_high_first(api):
    c, i = api
    q = c.get("/classes/%d/risk-queue?subject_id=%d" % (i["cls"], i["maths"]), headers=STAFF).json()["queue"]
    order = {"High": 0, "Medium": 1, "Low": 2}
    assert [order[r["risk"]] for r in q] == sorted(order[r["risk"]] for r in q) and len(q) == 6
    same = [r for r in q if r["risk"] == q[0]["risk"]]
    assert [r["gap_to_target"] for r in same] == sorted((r["gap_to_target"] for r in same), reverse=True)
    overall = c.get("/classes/%d/risk-queue" % i["cls"], headers=STAFF).json()["queue"]
    assert len(overall) == 6


def test_heatmap_and_summary(api):
    c, i = api
    h = c.get("/classes/%d/topic-heatmap?subject_id=%d" % (i["cls"], i["maths"]), headers=STAFF).json()
    assert len(h["students"]) == 6 and len(h["topics"]) == 9
    a = next(s for s in h["students"] if s["name"] == "Student A")
    names = [t["name"] for t in h["topics"]]
    assert a["cells"][names.index("Probability")]["band"] == "Needs improvement" and a["cells"][names.index("Surface Areas & Volumes")] is None
    s = c.get("/classes/%d/summary" % i["cls"], headers=STAFF).json()
    assert s["students"] == 6 and s["high"] + s["medium"] + s["low"] == 6


def test_heatmap_lists_the_assessments_taken_and_can_show_one_test(api):
    c, i = api
    url = "/classes/%d/topic-heatmap?subject_id=%d" % (i["cls"], i["maths"])
    h = c.get(url, headers=STAFF).json()
    tests = h["assessments"]
    assert len(tests) >= 2 and all(t["students"] > 0 and t["average"] is not None for t in tests)
    assert [t["date"] for t in tests] == sorted(t["date"] for t in tests)                      # in the order they were taken
    a = next(s for s in h["students"] if s["name"] == "Student A")
    assert set(a["tests"]) == {str(t["id"]) for t in tests} and a["overall"] is not None and a["overall_band"]
    one = c.get(url + "&assessment_id=%d" % tests[0]["id"], headers=STAFF).json()
    a1 = next(s for s in one["students"] if s["name"] == "Student A")
    assert a1["overall"] == a["tests"][str(tests[0]["id"])]                                    # a single test's overall is that test's result
    assert all(cell is None or cell["n"] == 1 for cell in a1["cells"])
    assert c.get(url + "&assessment_id=999999", headers=STAFF).status_code == 404


def test_what_if_matches_prd_and_is_never_stored(api):
    c, i = api
    base = c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()
    body = lambda **k: dict(subject_id=i["maths"], **k)
    plus = c.post("/students/%d/what-if" % i["a"], json=body(scenario="plus10"), headers=STAFF).json()
    assert plus["stored"] is False and (plus["estimate"]["low"], plus["estimate"]["high"]) == (70, 78)
    prac = c.post("/students/%d/what-if" % i["a"], json=body(scenario="practice"), headers=STAFF).json()
    assert (prac["estimate"]["low"], prac["estimate"]["high"]) == (71, 79)
    custom = c.post("/students/%d/what-if" % i["a"], json=body(targets={str(i["topic"]["Probability"]): 500}), headers=STAFF).json()
    assert custom["targets"][str(i["topic"]["Probability"])] == 100.0           # capped at 100
    assert c.post("/students/%d/what-if" % i["a"], json=body(targets={"99999": 50}), headers=STAFF).status_code == 422
    assert c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"] == base["predictions"]


def test_students_see_only_themselves_and_staff_endpoints_are_closed_to_them(api):
    c, i = api
    me = {"X-Role": "student", "X-School-Id": "1", "X-Student-Id": str(i["a"])}
    assert c.get("/students/%d/predictions" % i["a"], headers=me).status_code == 200
    assert c.get("/students/%d/predictions" % i["other"], headers=me).status_code == 403
    assert c.get("/classes/%d/risk-queue" % i["cls"], headers=me).status_code == 403
    assert c.post("/recompute", json={}, headers=me).status_code == 403
    assert c.get("/students/%d/predictions" % i["a"], headers={"X-Role": "student", "X-School-Id": "1"}).status_code == 400


def test_school_isolation(api):
    c, i = api
    s2 = {"X-Role": "teacher", "X-School-Id": "2"}
    assert c.get("/students/%d/predictions" % i["a"], headers=s2).status_code == 404
    assert c.get("/classes/%d/summary" % i["cls"], headers=s2).status_code == 404
    assert c.get("/classes", headers=s2).json() != c.get("/classes", headers=STAFF).json()


def test_intervention_loop_over_http_reproduces_prd(api):
    c, i = api
    from app.models import Recommendation
    rep = c.get("/students/%d/report" % i["a"], headers=STAFF).json()
    # recommendation ids come from the stored rows
    with sessionmaker(dbmod._engine)() as s:
        recs = {s.get(Topic, r.topic_id).name: r.rec_id for r in s.scalars(select(Recommendation).where(Recommendation.student_id == i["a"], Recommendation.status == "open",
                                                                                                             Recommendation.priority_rank.is_not(None)))}
    ids = {}
    for name in ("Probability", "Circles", "Electricity"):
        r = c.post("/interventions", json={"rec_id": recs[name], "start_date": "2027-01-12"}, headers=STAFF)
        assert r.status_code == 201 and r.json()["due_date"] == "2027-01-26"
        ids[name] = r.json()["id"]
    assert c.post("/interventions", json={"rec_id": recs["Probability"]}, headers=STAFF).status_code == 409     # already accepted
    for name, iid in ids.items():
        assert c.patch("/interventions/%d" % iid, json={"action": "complete"}, headers=STAFF).status_code == 409   # must start first
        assert c.patch("/interventions/%d" % iid, json={"action": "start"}, headers=STAFF).json()["status"] == "in_progress"
        assert c.patch("/interventions/%d" % iid, json={"action": "complete"}, headers=STAFF).json()["reassessment_id"]
    out = None
    for name, pct in (("Probability", 64), ("Circles", 70), ("Electricity", 63)):
        out = c.patch("/interventions/%d" % ids[name], json={"action": "result", "marks_obtained": 15 * pct / 100, "max_marks": 15}, headers=STAFF)
        assert out.status_code == 200
    after = {p["subject"]: p for p in c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"]}
    assert (after["Mathematics"]["low"], after["Mathematics"]["high"], after["Mathematics"]["risk"]) == (72, 80, "Low")
    assert (after["Science"]["low"], after["Science"]["high"], after["Science"]["risk"]) == (58, 72, "Medium")
    lst = c.get("/interventions?class_id=%d" % i["cls"], headers=STAFF).json()
    assert [x["status"] for x in lst] == ["reassessed"] * 3
    assert c.patch("/interventions/%d" % ids["Probability"], json={"action": "result"}, headers=STAFF).status_code in (409, 422)


def test_config_versions_and_recompute(api):
    c, i = api
    assert c.put("/config", json={"overrides": {"bands": {"strong": 75}}}, headers=STAFF).status_code == 403     # admin only
    r = c.put("/config", json={"overrides": {"student_targets": {str(i["a"]): 90}}}, headers=ADMIN).json()
    assert r["version"] == 2 and r["job_id"]
    j = c.get("/jobs/%d" % r["job_id"], headers=STAFF).json()
    assert j["status"] == "done" and j["result"]["students"] == 6 and j["result"]["errors"] == []
    m = next(p for p in c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()["predictions"] if p["subject"] == "Mathematics")
    assert m["config_version"] == 2 and m["risk"] == "High"
    assert c.put("/config", json={"overrides": {"bands": {"strong": 50}}}, headers=ADMIN).status_code == 422     # bands out of order
    assert c.put("/config", json={"overrides": {"prediction": {"w_h": 0.9}}}, headers=ADMIN).status_code == 422   # weights must add to 1
    cfg = c.get("/config", headers=STAFF).json()
    assert cfg["version"] == 2 and [h["version"] for h in cfg["history"]] == [1, 2]


def test_recompute_job_and_sync_endpoints(api):
    c, i = api
    r = c.post("/recompute", json={"student_ids": [i["a"]], "reason": "marks published"}, headers=STAFF)
    assert r.status_code == 202
    j = c.get("/jobs/%d" % r.json()["job_id"], headers=STAFF).json()
    assert j["status"] == "done" and j["result"]["students"] == 1 and j["seconds"] < 30
    assert c.get("/jobs/999", headers=STAFF).status_code == 404
    s = c.post("/sync", json={}, headers=ADMIN)
    assert s.status_code == 202
    sj = c.get("/jobs/%d" % s.json()["job_id"], headers=ADMIN).json()
    assert sj["status"] == "done" and sj["result"]["scores_added"] == 0 and sj["result"]["errors"] == []     # nothing new: idempotent
    assert c.post("/sync", json={}, headers=STAFF).status_code == 403


def test_versioned_api_prefix_serves_the_same_routes(api):
    c, i = api
    assert c.get("/api/v1/health").json()["status"] == "ok"
    a = c.get("/api/v1/students/%d/predictions" % i["a"], headers=STAFF).json()
    b = c.get("/students/%d/predictions" % i["a"], headers=STAFF).json()
    assert a == b
