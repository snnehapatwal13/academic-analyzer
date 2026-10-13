import numpy as np
import pytest
from sqlalchemy import func, select

from app.models import Assessment, Score, Student
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from scripts.demo_data import (MATHS_EXAMS, SCIENCE_EXAMS, TYPE_WEIGHT, build_rows, student_a_pcts, write_csvs)


@pytest.fixture()
def erp(tmp_path):
    write_csvs(tmp_path, build_rows(n_random=5))
    return CsvErpSource(tmp_path)


@pytest.fixture()
def synced(session, erp):
    clone_template_to_school(session, 1, "CBSE")
    res = sync_school(session, 1, erp)
    session.commit()
    return res


def test_sync_loads_everything_and_skips_unpublished_final(session, synced):
    assert synced.errors == []
    assert synced.students_added == 6 and synced.assessments_added == 19
    refs = {a.erp_exam_ref for a in session.scalars(select(Assessment))}
    assert "M-FINAL" not in refs and "M-PB" in refs
    assert session.scalar(select(func.count()).select_from(Score)) == 6 * (5 * 8 + 3 * 6 + 6 * 6 + 5 * 8)


def test_sync_is_idempotent_and_detects_changes(session, erp, synced):
    again = sync_school(session, 1, erp)
    assert (again.students_added, again.scores_added, again.scores_updated) == (0, 0, 0)
    assert not again.changed
    sc = session.scalar(select(Score).limit(1))
    sc.marks_obtained = sc.marks_obtained - 0.5 if sc.marks_obtained >= 0.5 else sc.marks_obtained + 0.5
    session.flush()
    fixed = sync_school(session, 1, erp)
    assert fixed.scores_updated == 1 and fixed.changed_student_ids == {sc.student_id}


def test_incremental_sync_only_touches_named_exams(session, erp):
    clone_template_to_school(session, 1, "CBSE")
    res = sync_school(session, 1, erp, exam_refs=["M-CT1"])
    assert res.assessments_added == 1 and res.scores_added == 6 * 8


def test_unknown_topic_is_reported_not_crashing(session, tmp_path):
    rows = build_rows(n_random=1)
    rows["marks"][0]["topic"] = "Nonexistent"
    write_csvs(tmp_path, rows)
    clone_template_to_school(session, 1, "CBSE")
    res = sync_school(session, 1, CsvErpSource(tmp_path))
    assert len(res.errors) == 1 and "Nonexistent" in res.errors[0]


def test_school_isolation(session, erp, synced):
    clone_template_to_school(session, 2, "CBSE")
    sync_school(session, 2, erp)
    session.commit()
    assert session.scalar(select(func.count()).select_from(Student).where(Student.school_id == 1)) == 6
    assert session.scalar(select(func.count()).select_from(Student).where(Student.school_id == 2)) == 6


def _weighted(rows, exam_weights, topic_filter=None):
    num = den = 0.0
    for r in rows:
        if topic_filter and r["topic"] not in topic_filter:
            continue
        w = exam_weights[r["erp_exam_ref"]]
        num += w * float(r["marks_obtained"])
        den += w * float(r["max_marks"])
    return 100 * num / den


def test_student_a_matches_prd_worked_example():
    rows = [r for r in build_rows(n_random=0)["marks"] if r["erp_student_ref"] == "STU-A"]
    mw = {e[0]: TYPE_WEIGHT[e[1]] for e in MATHS_EXAMS}
    sw = {e[0]: TYPE_WEIGHT[e[1]] for e in SCIENCE_EXAMS}
    maths = [r for r in rows if r["erp_exam_ref"].startswith("M-")]
    science = [r for r in rows if r["erp_exam_ref"].startswith("S-")]
    # per-assessment subject % -> 52,58,64,69,72
    for ref, target in zip(["M-CT1", "M-CT2", "M-HY", "M-CT3", "M-PB"], [52, 58, 64, 69, 72]):
        sub = [r for r in maths if r["erp_exam_ref"] == ref]
        assert _weighted(sub, mw) == pytest.approx(target, abs=1e-3)
    assert _weighted(maths, mw) == pytest.approx(65.375, abs=1e-3)                       # H
    recent = [r for r in maths if r["erp_exam_ref"] in ("M-HY", "M-CT3", "M-PB")]
    assert _weighted(recent, mw) == pytest.approx(68.83, abs=0.01)                      # R
    assert _weighted(maths, mw, {"Probability"}) == pytest.approx(42, abs=1e-3)
    assert _weighted(maths, mw, {"Circles"}) == pytest.approx(58, abs=1e-3)
    assert _weighted(maths, mw, {"Polynomials", "Quadratic Equations", "Arithmetic Progressions"}) == pytest.approx(84, abs=1e-3)
    assert _weighted(maths, mw, {"Circles", "Triangles", "Coordinate Geometry"}) == pytest.approx(61, abs=1e-3)
    assert _weighted(science, sw) == pytest.approx(62, abs=1e-3)
    assert _weighted(science, sw, {"Electricity"}) == pytest.approx(45, abs=1e-3)
    assert _weighted(science, sw, {"Heredity", "Life Processes"}) == pytest.approx(67, abs=1e-3)
    # Circles declines at topic level; Probability and Electricity are flat; all percentages stay in 0..100
    pc = student_a_pcts()
    assert np.polyfit(range(5), pc["Mathematics"]["Circles"], 1)[0] <= -2
    assert abs(np.polyfit(range(5), pc["Mathematics"]["Probability"], 1)[0]) < 2
    assert all(0 <= v <= 100 for subj in pc.values() for series in subj.values() for v in series)
    # Maths slope +5.1 with residual SD ~0.9
    slope, icpt = np.polyfit(range(5), [52, 58, 64, 69, 72], 1)
    assert slope == pytest.approx(5.1) and np.std(np.array([52, 58, 64, 69, 72]) - (slope * np.arange(5) + icpt)) == pytest.approx(0.9, abs=0.05)
