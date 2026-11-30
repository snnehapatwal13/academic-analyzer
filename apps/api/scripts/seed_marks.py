"""Adds three published tests per subject (marks included) to the classes that seed_sample created, then recomputes predictions.

Run seed_sample first. Safe to re-run: a test that already exists is skipped.
Usage: python -m scripts.seed_marks
"""
from __future__ import annotations

from datetime import date

from sqlalchemy import select

from app.db import get_engine, init_db, session_scope
from app.deps import Ctx
from app.models import Assessment, AssessmentType, Class, Domain, Enrolment, Student, Subject, Topic, User
from app.services import marks, sheets
from app.services.pipeline import run_school

SCHOOL_ID = 1
YEAR = "2026-27"
GRADES = (1, 2, 3, 4, 5, 6, 7, 8, 11, 12)           # classes IX and X already have ERP marks
TESTS = [("Class Test 1", "Class test", date(2026, 7, 14), 20), ("Half Yearly", "Half Yearly", date(2026, 9, 21), 50), ("Class Test 2", "Class test", date(2026, 11, 10), 20)]
ABILITY = [86, 70, 56, 40]                          # strong, steady, borderline, struggling: so every class shows a mix of risk
DRIFT = [4, 0, -5, 6]                               # per test: improving, flat, slipping, catching up
TOPIC_BIAS = {"Core concepts": 3, "Application": -6, "Practice and revision": 2}


def pct(grade: int, n: int, subject: str, topic: str, k: int) -> float:
    base = ABILITY[(n + grade) % 4] + DRIFT[(n + grade * 2) % 4] * k
    noise = ((grade * 31 + n * 17 + len(subject) * 7 + k * 13 + len(topic) * 5) % 9) - 4
    bias = -4 if subject == "Mathematics" else 0
    return max(8.0, min(98.0, base + TOPIC_BIAS.get(topic, 0) + bias + noise))


def main() -> None:
    engine = get_engine()
    init_db(engine)
    made = scored = 0
    with session_scope(engine, bypass=True) as s:
        admin = s.scalar(select(User).where(User.email == "admin@demo.school"))
        ctx = Ctx(school_id=SCHOOL_ID, role="admin", user="Priya Sharma", user_id=admin.user_id if admin else None)
        types = {t.name: t for t in s.scalars(select(AssessmentType).where(AssessmentType.school_id == SCHOOL_ID))}
        for g in GRADES:
            cls = s.scalar(select(Class).where(Class.school_id == SCHOOL_ID, Class.grade == g, Class.academic_year == YEAR))
            if cls is None:
                continue
            roster = list(s.scalars(select(Student).join(Enrolment, Enrolment.student_id == Student.student_id)
                                    .where(Enrolment.class_id == cls.class_id).order_by(Student.admission_no)))
            for sub in s.scalars(select(Subject).where(Subject.class_id == cls.class_id)):
                topics = list(s.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).where(Domain.subject_id == sub.subject_id, Topic.is_active.is_(True))))
                if not topics or not roster:
                    continue
                for k, (label, type_name, on, max_marks) in enumerate(TESTS):
                    title = "%s %s" % (sub.name, label)
                    old = s.scalar(select(Assessment).where(Assessment.class_id == cls.class_id, Assessment.subject_id == sub.subject_id, Assessment.title == title))
                    if old is not None and old.status == "published":
                        continue
                    if old is not None:                                   # an empty draft from seed_sample: replace it
                        marks.delete_assessment(s, ctx, old.assessment_id)
                    a = marks.create_assessment(s, ctx, cls.class_id, sub.subject_id, types[type_name].type_id, title, on, max_marks, None,
                                                [(t.topic_id, round(max_marks * t.exam_weight, 2)) for t in topics])
                    cells = []
                    for n, st in enumerate(roster, 1):
                        for t in topics:
                            top = max_marks * t.exam_weight
                            cells.append((st.student_id, t.topic_id, round(top * pct(g, n, sub.name, t.name, k) / 100 * 2) / 2))
                    sheets.save_cells(s, ctx, a["id"], cells, [])
                    sheets.publish(s, ctx, a["id"])
                    made += 1
                    scored += len(cells)
        s.flush()
        rep = run_school(s, SCHOOL_ID)
    print("published %d tests (%d marks); recomputed %d students, errors %d" % (made, scored, rep.students, len(rep.errors)))


if __name__ == "__main__":
    main()
