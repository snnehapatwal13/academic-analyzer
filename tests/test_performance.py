import pandas as pd
import pytest
from sqlalchemy import select

from app.config import Settings, Bands, update_config
from app.engines.classify import AVERAGE, NEEDS_IMPROVEMENT, STRONG, WEAK, band_for, is_provisional
from app.engines.performance import (FRAME_COLUMNS, Structure, compute_performance, load_structure,
                                     run_performance)
from app.models import PerformanceRecord, Student, Subject, Topic
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from scripts.demo_data import build_rows, write_csvs


def frame(rows):
    """rows: (assessment_id, topic_id, marks, max, weight, is_final, absent)"""
    return pd.DataFrame([(a, t, m, M, w, f, ab, "2026-01-01") for a, t, m, M, w, f, ab in rows],
                        columns=FRAME_COLUMNS)


STRUCT = Structure(
    topics=pd.DataFrame([(1, 10, 100, 0.5), (2, 10, 100, 0.5), (3, 20, 100, 1.0), (4, 30, 200, 1.0)],
                        columns=["topic_id", "domain_id", "subject_id", "exam_weight"]),
    subject_final_max={100: 100.0, 200: 50.0})


def by(results, level, ref=None):
    return next(r for r in results if r.level == level and r.level_ref == ref)


# ------------------------------------------------------------- classification
@pytest.mark.parametrize("pct,band", [(100, STRONG), (80, STRONG), (79.99, AVERAGE), (60, AVERAGE),
                                      (59.99, NEEDS_IMPROVEMENT), (40, NEEDS_IMPROVEMENT), (39.99, WEAK), (0, WEAK)])
def test_band_edges(pct, band):
    assert band_for(pct, Bands()) == band


def test_bands_follow_school_thresholds():
    assert band_for(75, Bands(strong=75)) == STRONG


def test_provisional_until_two_assessments():
    assert is_provisional(1, 2) and not is_provisional(2, 2)


# ------------------------------------------------------------------- formula
def test_weighted_percentage_at_topic_level():
    f = frame([(1, 1, 30, 50, 1.0, False, False), (2, 1, 20, 50, 3.0, False, False)])  # (30+60)/(50+150)=45%
    r = by(compute_performance(f, STRUCT, Settings()), "topic", 1)
    assert r.pct == pytest.approx(45.0) and r.n_assessments == 2 and not r.provisional and r.inputs == [1, 2]


def test_domain_sums_marks_never_averages_averages():
    # topic 1: 5/10 = 50%; topic 2: 90/100 = 90%. Average of averages = 70; sum of marks = 95/110 = 86.36
    f = frame([(1, 1, 5, 10, 1.0, False, False), (1, 2, 90, 100, 1.0, False, False)])
    assert by(compute_performance(f, STRUCT, Settings()), "domain", 10).pct == pytest.approx(100 * 95 / 110)


def test_overall_weighted_by_subject_final_max_marks():
    f = frame([(1, 3, 80, 100, 1.0, False, False), (1, 4, 40, 100, 1.0, False, False)])  # subj 100 -> 80, subj 200 -> 40
    r = compute_performance(f, STRUCT, Settings())
    assert by(r, "overall").pct == pytest.approx((80 * 100 + 40 * 50) / 150)  # 100-mark subject counts more


def test_final_exam_absent_and_untagged_rows_are_ignored():
    f = frame([(1, 1, 40, 100, 1.0, False, False),
               (2, 1, 100, 100, 3.0, True, False),     # final exam: prediction target, never an input
               (3, 1, 0, 100, 1.0, False, True),       # absent: not a zero
               (4, None, 100, 100, 1.0, False, False)])  # not tagged to a topic
    r = by(compute_performance(f, STRUCT, Settings()), "topic", 1)
    assert r.pct == pytest.approx(40) and r.n_assessments == 1 and r.provisional


def test_empty_frame_gives_no_results():
    assert compute_performance(frame([]), STRUCT, Settings()) == []


def test_band_uses_school_settings():
    f = frame([(1, 1, 76, 100, 1.0, False, False), (2, 1, 76, 100, 1.0, False, False)])
    assert by(compute_performance(f, STRUCT, Settings()), "topic", 1).band == AVERAGE
    s = Settings(bands=Bands(strong=75, average=60, needs_improvement=40))
    assert by(compute_performance(f, STRUCT, s), "topic", 1).band == STRONG


# ------------------------------------------------------- database / Student A
@pytest.fixture()
def seeded(session, tmp_path):
    write_csvs(tmp_path, build_rows(n_random=3))
    clone_template_to_school(session, 1, "CBSE")
    sync_school(session, 1, CsvErpSource(tmp_path))
    session.commit()
    return session


def student_a(session):
    return session.scalar(select(Student).where(Student.erp_student_ref == "STU-A"))


def test_student_a_performance_matches_prd(seeded):
    a = student_a(seeded)
    recs = run_performance(seeded, 1, a.student_id)
    topic_ids = {t.name: t.topic_id for t in seeded.scalars(select(Topic))}
    subj_ids = {s.name: s.subject_id for s in seeded.scalars(select(Subject))}
    pct = {(r.level, r.level_ref): r for r in recs}
    assert pct[("topic", topic_ids["Probability"])].pct == pytest.approx(42, abs=0.01)
    assert pct[("topic", topic_ids["Probability"])].band == NEEDS_IMPROVEMENT
    assert pct[("topic", topic_ids["Circles"])].pct == pytest.approx(58, abs=0.01)
    assert pct[("topic", topic_ids["Electricity"])].pct == pytest.approx(45, abs=0.01)
    assert pct[("subject", subj_ids["Mathematics"])].pct == pytest.approx(65.375, abs=0.01)
    assert pct[("subject", subj_ids["Science"])].pct == pytest.approx(62, abs=0.01)
    assert pct[("overall", None)].pct == pytest.approx((65.375 + 62 + 78.8 + 631 / 9) / 4, abs=0.01)   # 69%, as in the PRD
    algebra = next(r for r in recs if r.level == "domain" and r.pct == pytest.approx(84, abs=0.01))
    assert algebra.band == STRONG
    assert pct[("subject", subj_ids["Mathematics"])].n_assessments == 5
    assert topic_ids["Surface Areas & Volumes"] not in {r.level_ref for r in recs if r.level == "topic"}  # untested


def test_records_are_appended_with_config_version_and_inputs(seeded):
    a = student_a(seeded)
    first = run_performance(seeded, 1, a.student_id)
    update_config(seeded, 1, {"bands": {"strong": 75}})
    second = run_performance(seeded, 1, a.student_id)
    assert {r.config_version for r in first} == {1} and {r.config_version for r in second} == {2}
    assert seeded.query(PerformanceRecord).count() == len(first) + len(second)   # append-only
    assert all(r.inputs for r in first)


def test_as_of_date_replays_the_past(seeded):
    from datetime import date
    a = student_a(seeded)
    maths = seeded.scalar(select(Subject).where(Subject.name == "Mathematics")).subject_id
    early = run_performance(seeded, 1, a.student_id, as_of_date=date(2026, 8, 31))
    r = next(r for r in early if r.level == "subject" and r.level_ref == maths)
    assert r.n_assessments == 2 and r.pct == pytest.approx(55, abs=0.01)   # tests of 52 and 58, equal weight


def test_other_school_data_never_leaks(seeded, tmp_path):
    clone_template_to_school(seeded, 2, "CBSE")
    assert load_structure(seeded, 2).topics["topic_id"].isin(load_structure(seeded, 1).topics["topic_id"]).sum() == 0
