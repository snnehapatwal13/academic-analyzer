from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.config import update_config, load_config
from app.models import (Assessment, Intervention, PerformanceRecord, PredictionRecord, Recommendation, Score, Student, Subject, Topic)
from app.services import interventions as iv
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from app.services.pipeline import run_school, run_student
from scripts.demo_data import build_rows, write_csvs


@pytest.fixture()
def w(session, tmp_path):
    write_csvs(tmp_path, build_rows(n_random=5))
    clone_template_to_school(session, 1, "CBSE")
    sync_school(session, 1, CsvErpSource(tmp_path))
    session.commit()
    a = session.scalar(select(Student).where(Student.erp_student_ref == "STU-A"))
    return dict(s=session, a=a.student_id, maths=session.scalar(select(Subject).where(Subject.name == "Mathematics")).subject_id,
                sci=session.scalar(select(Subject).where(Subject.name == "Science")).subject_id,
                topic={t.name: t.topic_id for t in session.scalars(select(Topic))})


def latest(s, student, subject):
    q = select(PredictionRecord).where(PredictionRecord.student_id == student)
    q = q.where(PredictionRecord.subject_id == subject) if subject else q.where(PredictionRecord.subject_id.is_(None))
    return s.scalars(q.order_by(PredictionRecord.pred_id.desc())).first()


def test_run_student_stores_versioned_results(w):
    s = w["s"]
    run_student(s, 1, w["a"], now=datetime(2027, 1, 12, 9, 40))
    m = latest(s, w["a"], w["maths"])
    assert (m.predicted, m.low, m.high, m.confidence, m.risk) == (72.4, 68, 76, "Moderate", "Medium")
    assert m.config_version == 1 and m.as_of == datetime(2027, 1, 12, 9, 40) and m.model_version == "rule-v1"
    assert m.factors["factors"][0] == "Maths Pre-board 72% at weight 3 lifts the recent average"
    assert m.factors["features"]["H"] == 65.4 and m.factors["features"]["coverage"] == 85.0
    sci = latest(s, w["a"], w["sci"])
    assert (sci.low, sci.high) == (56, 70)
    overall = latest(s, w["a"], None)
    assert (overall.predicted, overall.low, overall.high, overall.risk) == (72.6, 67, 78, "Medium")      # PRD: overall 67-78%
    by = {s_.name: latest(s, w["a"], s_.subject_id) for s_ in s.scalars(select(Subject))}
    assert (by["English"].low, by["English"].high, by["English"].confidence, by["English"].risk) == (76, 86, "High", "Low")
    assert (by["Social Science"].low, by["Social Science"].high, by["Social Science"].confidence, by["Social Science"].risk) == (68, 80, "Moderate", "Medium")
    perf = {(r.level, r.level_ref): r for r in s.scalars(select(PerformanceRecord).where(PerformanceRecord.student_id == w["a"]))}
    maths = perf[("subject", w["maths"])]
    assert maths.trend == "Improving" and maths.slope == pytest.approx(5.1, abs=0.01) and maths.n_assessments == 5
    assert perf[("topic", w["topic"]["Circles"])].trend == "Declining"          # topic trend rides on the record too
    assert all(r.config_version == 1 and r.inputs for r in perf.values())


def test_recommendations_and_priorities_are_stored(w):
    s = w["s"]
    run_student(s, 1, w["a"])
    recs = s.scalars(select(Recommendation).where(Recommendation.student_id == w["a"], Recommendation.status == "open")).all()
    topics = {r.topic_id: r for r in recs if r.priority_rank}
    got = sorted((r.priority_score, s.get(Topic, r.topic_id).name) for r in topics.values())
    assert [n for _, n in reversed(got)] == ["Electricity", "Probability", "Circles"]
    assert [round(sc, 1) for sc, _ in reversed(got)] == [3.6, 3.3, 3.2]
    assert any(r.action_type == "cov" for r in recs)                             # Science coverage 69%


def test_results_append_and_old_recommendations_are_superseded(w):
    s = w["s"]
    run_student(s, 1, w["a"])
    n1 = s.scalar(select(func.count()).select_from(PredictionRecord))
    run_student(s, 1, w["a"])
    assert s.scalar(select(func.count()).select_from(PredictionRecord)) == 2 * n1
    st = [r.status for r in s.scalars(select(Recommendation).where(Recommendation.student_id == w["a"]))]
    assert st.count("superseded") == st.count("open") and st.count("open") >= 3


def test_student_target_replaces_pass_mark_and_is_versioned(w):
    s = w["s"]
    run_student(s, 1, w["a"])
    assert latest(s, w["a"], w["maths"]).risk == "Medium"
    ver, _ = update_config(s, 1, {"student_targets": {str(w["a"]): 90}})
    run_student(s, 1, w["a"])
    m = latest(s, w["a"], w["maths"])
    assert ver == 2 and m.config_version == 2
    assert m.risk == "High" and any("student target" in r for r in m.factors["escalation"])   # low end 68 < 90 -> raised


def test_run_school_recomputes_everyone_and_is_fast(w):
    rep = run_school(w["s"], 1)
    assert rep.students == 6 and rep.errors == [] and rep.seconds < 30
    assert w["s"].scalar(select(func.count(func.distinct(PredictionRecord.student_id)))) == 6


def test_other_schools_are_untouched(w):
    s = w["s"]
    clone_template_to_school(s, 2, "CBSE")
    run_school(s, 2)
    assert s.scalar(select(func.count()).select_from(PredictionRecord).where(PredictionRecord.school_id == 2)) == 0
    run_school(s, 1)
    assert s.scalar(select(func.count()).select_from(PredictionRecord).where(PredictionRecord.school_id == 2)) == 0


def open_rec(s, student, topic_id):
    return s.scalar(select(Recommendation).where(Recommendation.student_id == student, Recommendation.topic_id == topic_id,
                                                 Recommendation.status == "open", Recommendation.priority_rank.is_not(None)))


def test_reassessment_loop_moves_prediction_as_in_prd(w):
    s = w["s"]
    run_student(s, 1, w["a"], now=datetime(2027, 1, 12, 9, 0))
    day = date(2027, 1, 12)
    ivs = {}
    for name in ("Probability", "Circles", "Electricity"):
        ivs[name] = iv.assign(s, 1, open_rec(s, w["a"], w["topic"][name]).rec_id, "Kavita Rao", start=day)
        assert ivs[name].due_date == day + timedelta(days=14) and ivs[name].status == "assigned"
    # the three-topic limit holds: another open recommendation cannot be assigned
    run_student(s, 1, w["a"])                                                    # assigned topics are not re-recommended
    leftover = s.scalars(select(Recommendation).where(Recommendation.student_id == w["a"], Recommendation.status == "open",
                                                      Recommendation.priority_rank.is_not(None))).all()
    assert leftover == []
    for x in ivs.values():
        iv.start(s, 1, x.intervention_id)
        iv.complete(s, 1, x.intervention_id, today=date(2027, 1, 26))
        assert x.reassessment_id and s.get(Assessment, x.reassessment_id).title.startswith("Reassessment")
    out = {}
    for name, pct in (("Probability", 64), ("Circles", 70), ("Electricity", 63)):
        out[name] = iv.record_result(s, 1, ivs[name].intervention_id, marks_obtained=15 * pct / 100, max_marks=15, now=datetime(2027, 1, 27, 10, 0))
    assert all(x.status == "reassessed" for x in ivs.values())
    m = latest(s, w["a"], w["maths"])
    assert m.predicted == pytest.approx(76.4, abs=0.05) and (m.low, m.high, m.risk) == (72, 80, "Low")
    assert m.factors["shift"] == pytest.approx(4.0, abs=0.05)
    sci = latest(s, w["a"], w["sci"])
    assert (sci.predicted, sci.low, sci.high, sci.risk) == (65.2, 58, 72, "Medium")
    # the first reassessment alone moved Maths by (64 - 42) x 0.10 = 2.2
    assert out["Probability"]["before"].predicted == 72.4 and out["Probability"]["after"].predicted == pytest.approx(74.6, abs=0.05)
    # reassessments stay out of the subject trend line: n and slope are unchanged
    assert m.factors["features"]["n"] == 5 and m.factors["features"]["slope"] == 5.1


def test_lifecycle_rules_are_enforced(w):
    s = w["s"]
    run_student(s, 1, w["a"])
    rec = open_rec(s, w["a"], w["topic"]["Probability"])
    x = iv.assign(s, 1, rec.rec_id, "KR", start=date(2027, 1, 12))
    with pytest.raises(iv.InterventionError):
        iv.complete(s, 1, x.intervention_id)                                     # must be started first
    with pytest.raises(iv.InterventionError):
        iv.assign(s, 1, rec.rec_id, "KR")                                        # recommendation already accepted
    iv.start(s, 1, x.intervention_id)
    iv.complete(s, 1, x.intervention_id, today=date(2027, 1, 26))
    with pytest.raises(iv.InterventionError):
        iv.record_result(s, 1, x.intervention_id, 20, 15)                        # marks above the maximum
    with pytest.raises(iv.InterventionError):
        iv.assign(s, 2, rec.rec_id, "KR")                                        # other school cannot see it


def test_fourth_active_topic_is_refused(w):
    s = w["s"]
    from app.models import Recommendation as R
    run_student(s, 1, w["a"])
    for name in ("Probability", "Circles", "Electricity"):
        iv.assign(s, 1, open_rec(s, w["a"], w["topic"][name]).rec_id, "KR")
    extra = R(school_id=1, student_id=w["a"], topic_id=w["topic"]["Statistics"], priority_rank=1, action_type="ni", status="open",
              as_of=datetime.utcnow())
    s.add(extra); s.flush()
    with pytest.raises(iv.InterventionError, match="3 active"):
        iv.assign(s, 1, extra.rec_id, "KR")
