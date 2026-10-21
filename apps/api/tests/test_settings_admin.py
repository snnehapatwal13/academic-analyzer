"""M2 step 4: thresholds, assessment types, rules, targets and the settings history."""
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
from app.models import AnalyticsConfig, Class, Enrolment, Membership, School, Student, User
from app.services.board_templates import clone_template_to_school

pytestmark = pytest.mark.real_auth
PW = "correct-horse-battery"
H = {"X-Requested-With": "fetch"}
S = "/api/v1/settings"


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
            clone_template_to_school(s, sid, "CBSE", grade=10, academic_year="2026-27", school_name="x")
        cid = s.scalar(select(Class.class_id).where(Class.school_id == 1))
        for i, n in enumerate(("Asha", "Bela", "Chitra")):
            st = Student(school_id=1, erp_student_ref="r%d" % i, name=n, admission_no="A%d" % i)
            s.add(st)
            s.flush()
            s.add(Enrolment(school_id=1, student_id=st.student_id, class_id=cid, section="A", academic_year="2026-27"))
        s.commit()
    yield Session


def client_as(email):
    c = TestClient(app)
    assert c.post("/api/v1/auth/login", json=dict(email=email, password=PW)).status_code == 200
    return c


def test_thresholds_start_at_the_prd_defaults(env):
    r = client_as("admin@g.test").get(S + "/thresholds").json()
    assert r["version"] == 1 and r["values"]["bands.needs_improvement"] == 40 and r["values"]["priority.target"] == 75
    assert r["defaults"] == r["values"] and "bands.strong" in r["labels"]


def test_changing_the_weak_threshold_is_versioned_with_old_and_new_values(env):
    c = client_as("admin@g.test")
    r = c.put(S + "/thresholds", json=dict(bands_needs_improvement=45), headers=H)
    assert r.status_code == 200 and r.json()["saved"] and r.json()["version"] == 2
    ch = r.json()["changes"]
    assert [(x["path"], x["old"], x["new"]) for x in ch] == [("bands.needs_improvement", 40, 45)]
    assert c.get(S + "/thresholds").json()["values"]["bands.needs_improvement"] == 45
    h = c.get(S + "/history").json()
    assert h["total"] == 2 and h["items"][0]["version"] == 2                                   # newest first
    top = h["items"][0]
    assert top["by"] == "admin" and top["saved"] and "40 -> 45" in top["note"]
    assert [(x["old"], x["new"]) for x in top["changes"]] == [(40, 45)]
    assert h["items"][1]["version"] == 1 and h["items"][1]["note"] == "Initial settings"        # the earlier version is kept


def test_saving_the_same_values_creates_no_new_version(env):
    c = client_as("admin@g.test")
    r = c.put(S + "/thresholds", json=dict(bands_needs_improvement=40, risk_pass_mark=33), headers=H)
    assert r.status_code == 200 and not r.json()["saved"] and r.json()["version"] == 1 and r.json()["changes"] == []
    with env() as s:
        assert len(list(s.scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == 1)))) == 1


@pytest.mark.parametrize("body,fragment", [
    (dict(bands_strong=50), "Strong > Average"),                      # below average (60)
    (dict(bands_needs_improvement=65), "Strong > Average"),
    (dict(bands_strong=120), "between 0 and 100"),
    (dict(risk_low_min=50), "Low risk must start above Medium"),
    (dict(priority_target=-5), "between 0 and 100"),
    (dict(recommendation_max_active_topics=0), "between 1 and 20"),
    (dict(recommendation_cycle_days=400), "between 1 and 90"),
    (dict(risk_pass_mark=101), "between 0 and 100"),
])
def test_invalid_thresholds_are_refused_and_nothing_is_saved(env, body, fragment):
    c = client_as("admin@g.test")
    r = c.put(S + "/thresholds", json=body, headers=H)
    assert r.status_code == 422 and fragment in r.json()["detail"]
    assert c.get(S + "/history").json()["total"] == 1


def test_several_changes_in_one_save_become_one_version(env):
    c = client_as("admin@g.test")
    r = c.put(S + "/thresholds", json=dict(bands_strong=85, priority_target=80, recommendation_cycle_days=10), headers=H).json()
    assert r["version"] == 2 and {x["path"] for x in r["changes"]} == {"bands.strong", "priority.target", "recommendation.cycle_days"}


def test_legacy_config_endpoint_gets_the_same_rules(env):
    c = client_as("admin@g.test")
    assert c.put("/api/v1/config", json=dict(overrides={"bands": {"strong": 50}}), headers=H).status_code == 422
    assert c.put("/api/v1/config", json=dict(overrides={"bands": {"strong": 85}}), headers=H).json()["version"] == 2
    assert c.put("/api/v1/config", json=dict(overrides={"bands": {"strong": 85}}), headers=H).json()["version"] == 2     # no-op


def test_assessment_types_are_versioned_and_protected(env):
    c = client_as("admin@g.test")
    r = c.post("/api/v1/assessment-types", json=dict(name="Lab test", weight=1.2), headers=H)
    assert r.status_code == 201
    tid = r.json()["id"]
    assert c.post("/api/v1/assessment-types", json=dict(name="lab TEST", weight=1), headers=H).status_code == 409
    assert c.put("/api/v1/assessment-types/%d" % tid, json=dict(weight=2.0), headers=H).status_code == 200
    notes = [i["note"] for i in c.get(S + "/history").json()["items"]]
    assert any("Lab test weight 1.2 -> 2" in n for n in notes) and any("Added type Lab test" in n for n in notes)
    types = {t["name"]: t for t in c.get("/api/v1/assessment-types").json()}
    assert types["Yearly"]["is_final"] and types["Yearly"]["used"]
    final = types["Yearly"]["id"]
    assert c.put("/api/v1/assessment-types/%d" % final, json=dict(weight=1), headers=H).status_code == 409
    assert c.delete("/api/v1/assessment-types/%d" % final, headers=H).status_code == 409
    assert c.delete("/api/v1/assessment-types/%d" % tid, headers=H).status_code == 200


def test_rules_changes_show_in_the_history(env):
    c = client_as("admin@g.test")
    rid = c.post("/api/v1/recommendation-rules", json=dict(condition="Absent twice", action="Call home", load="Once"), headers=H).json()["id"]
    c.put("/api/v1/recommendation-rules/weak", json=dict(on=False), headers=H)
    c.delete("/api/v1/recommendation-rules/" + rid, headers=H)
    top = c.get(S + "/history").json()["items"]
    labels = [x["label"] for v in top for x in v["changes"]]
    assert "Rule added: Absent twice" in labels and "Rule deleted: Absent twice" in labels
    assert any(x["path"] == "rules.weak.on" and x["old"] is True and x["new"] is False for v in top for x in v["changes"])
    assert c.delete("/api/v1/recommendation-rules/weak", headers=H).status_code == 409                    # built-in rules cannot be deleted


def test_student_targets_list_set_and_clear(env):
    c = client_as("admin@g.test")
    with env() as s:
        cid = s.scalar(select(Class.class_id).where(Class.school_id == 1))
    r = c.get(S + "/targets", params=dict(class_id=cid)).json()
    assert r["total"] == 3 and r["school_target"] == 75 and all(i["target"] is None for i in r["items"])
    asha = next(i for i in r["items"] if i["name"] == "Asha")
    assert c.put("/api/v1/students/%d/target" % asha["student_id"], json=dict(target=85), headers=H).status_code == 200
    assert c.put("/api/v1/students/%d/target" % asha["student_id"], json=dict(target=150), headers=H).status_code == 422
    after = c.get(S + "/targets", params=dict(class_id=cid)).json()
    assert {i["name"]: i["target"] for i in after["items"]}["Asha"] == 85
    assert [i["name"] for i in c.get(S + "/targets", params=dict(class_id=cid, q="bel")).json()["items"]] == ["Bela"]
    assert len(c.get(S + "/targets", params=dict(class_id=cid, page_size=2, page=2)).json()["items"]) == 1
    top = c.get(S + "/history").json()["items"][0]
    assert top["changes"][0]["new"] == 85 and "Asha" in top["note"]
    c.put("/api/v1/students/%d/target" % asha["student_id"], json=dict(target=None), headers=H)
    assert {i["name"]: i["target"] for i in c.get(S + "/targets", params=dict(class_id=cid)).json()["items"]}["Asha"] is None


def test_roles_and_school_isolation(env):
    admin, teacher, other = client_as("admin@g.test"), client_as("teacher@g.test"), client_as("admin@l.test")
    assert teacher.get(S + "/thresholds").status_code == 200 and teacher.get(S + "/history").status_code == 200
    assert teacher.put(S + "/thresholds", json=dict(bands_strong=90), headers=H).status_code == 403
    assert teacher.post("/api/v1/assessment-types", json=dict(name="X", weight=1), headers=H).status_code == 403
    assert TestClient(app).get(S + "/thresholds").status_code == 401
    admin.put(S + "/thresholds", json=dict(bands_strong=90), headers=H)
    assert other.get(S + "/thresholds").json()["values"]["bands.strong"] == 80                         # another school is unaffected
    assert other.get(S + "/history").json()["total"] == 1
    with env() as s:
        cid = s.scalar(select(Class.class_id).where(Class.school_id == 1))
    assert other.get(S + "/targets", params=dict(class_id=cid)).status_code == 404
