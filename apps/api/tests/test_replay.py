"""PLAN 5.1 / 5.3: only published marks count; results are append-only; a past state can be replayed read-only."""
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app import db as dbmod
from app.config import update_config
from app.models import Assessment, AssessmentType, PerformanceRecord, PredictionRecord, Score
from app.services.pipeline import run_school
from tests.test_api import ADMIN, STAFF, api  # noqa: F401  (the shared fixture)


def _sess():
    return sessionmaker(dbmod._engine)()


def _overall(c, sid, **params):
    r = c.get("/students/%d/replay" % sid, params=params, headers=STAFF)
    assert r.status_code == 200, r.text
    return r.json()


def test_replay_without_parameters_matches_the_stored_official_prediction(api):
    c, ids = api
    rep = _overall(c, ids["a"])
    stored = c.get("/students/%d/predictions" % ids["a"], headers=STAFF).json()["predictions"]
    by_subject = {p["subject_id"]: p for p in stored}
    for s in rep["subjects"]:
        p = by_subject[s["subject_id"]]
        assert (s["predicted"], s["low"], s["high"], s["risk"]) == (p["predicted"], p["low"], p["high"], p["risk"])
    assert rep["stored"] is False and rep["config_version"] == stored[0]["config_version"] and rep["assessments_used"] > 0


def test_replaying_an_earlier_date_uses_less_evidence_and_stores_nothing(api):
    c, ids = api
    with _sess() as s:
        dates = sorted(set(s.scalars(select(Assessment.date))))
        before = (s.scalar(select(func.count()).select_from(PredictionRecord)), s.scalar(select(func.count()).select_from(PerformanceRecord)))
    now = _overall(c, ids["a"])
    early = _overall(c, ids["a"], as_of=dates[1].isoformat())
    assert early["assessments_used"] < now["assessments_used"]
    assert early["as_of"] == dates[1].isoformat()
    with _sess() as s:
        after = (s.scalar(select(func.count()).select_from(PredictionRecord)), s.scalar(select(func.count()).select_from(PerformanceRecord)))
    assert before == after                                                       # replay never writes
    assert _overall(c, ids["a"], as_of="1999-01-01")["assessments_used"] == 0   # before anything happened


def test_an_old_settings_version_can_be_replayed(api):
    c, ids = api
    with _sess() as s:
        update_config(s, 1, {"risk": {"low_min": 99}}, note="stricter", by="test")
        s.commit()
    latest = _overall(c, ids["a"])
    first = _overall(c, ids["a"], config_version=1)
    assert latest["config_version"] == 2 and first["config_version"] == 1
    assert c.get("/students/%d/replay" % ids["a"], params={"config_version": 99}, headers=STAFF).status_code == 404
    assert c.get("/students/%d/replay" % ids["a"], params={"as_of": "nope"}, headers=STAFF).status_code == 422


def test_draft_marks_never_count(api):
    c, ids = api
    before = _overall(c, ids["a"])
    with _sess() as s:
        a0 = s.scalars(select(Assessment).where(Assessment.school_id == 1)).first()
        draft = Assessment(school_id=1, class_id=a0.class_id, subject_id=a0.subject_id, type_id=a0.type_id, title="Unpublished",
                           date=date(2026, 9, 1), max_marks=10, status="draft")
        s.add(draft)
        s.flush()
        topic = s.scalar(select(Score.topic_id).where(Score.assessment_id == a0.assessment_id))
        s.add(Score(school_id=1, student_id=ids["a"], assessment_id=draft.assessment_id, topic_id=topic, marks_obtained=0, max_marks=10))
        s.commit()
        draft_id = draft.assessment_id
    assert _overall(c, ids["a"]) == before                                       # a zero on a draft changes nothing
    with _sess() as s:
        s.get(Assessment, draft_id).status = "published"
        s.commit()
    assert _overall(c, ids["a"]) != before                                       # published, the same zero now counts


def test_stored_results_are_append_only(api):
    c, ids = api
    with _sess() as s:
        first = [(p.pred_id, p.predicted, p.as_of) for p in s.scalars(select(PredictionRecord).where(PredictionRecord.student_id == ids["a"]))]
        run_school(s, 1)
        s.commit()
        again = {p.pred_id: (p.pred_id, p.predicted, p.as_of) for p in s.scalars(select(PredictionRecord).where(PredictionRecord.student_id == ids["a"]))}
    assert len(again) == 2 * len(first)                                          # a recompute adds rows
    assert all(again[row[0]] == row for row in first)                            # and leaves the old ones untouched


def test_replay_respects_who_may_see_the_student(api):
    c, ids = api
    other_student = {"X-Role": "student", "X-School-Id": "1", "X-User": "Other", "X-Student-Id": str(ids["other"])}
    own = {"X-Role": "student", "X-School-Id": "1", "X-User": "Student A", "X-Student-Id": str(ids["a"])}
    assert c.get("/students/%d/replay" % ids["a"], headers=other_student).status_code == 403   # not someone else's
    assert c.get("/students/%d/replay" % ids["a"], headers=own).status_code == 200             # but your own is fine
