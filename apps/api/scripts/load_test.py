"""Performance check for PLAN 5.5: build a synthetic school and time a full recompute.

    python -m scripts.load_test --students 1000 --subjects 5

Creates its own school (never touches existing ones) with the given number of students, subjects of 8 topics each and 8
assessments per subject, then recomputes every student the way the nightly job does and prints the time. Use a throwaway
database; it adds a few hundred thousand rows. The target is 1,000 students x 5 subjects in under 5 minutes on one worker.
"""
from __future__ import annotations

import argparse
import random
import time
from datetime import date, timedelta

from sqlalchemy import insert, select

from app.config import seed_assessment_types
from app.db import get_engine, init_db, session_scope
from app.models import (Assessment, Class, Domain, Enrolment, School, Score, Student, Subject, Topic)
from app.services.pipeline import run_school

SUBJECT_NAMES = ["Mathematics", "Physics", "Chemistry", "Biology", "English", "History", "Geography", "Civics"]
TYPES = ["Class test", "Class test", "PT1", "Class test", "Half Yearly", "Class test", "PT2", "Pre-board"]


def build(students: int, subjects: int, seed: int = 7) -> int:
    rng = random.Random(seed)
    with session_scope(bypass=True) as s:
        school = School(name="Load test %d x %d" % (students, subjects), board="CBSE", academic_year_start=date(2026, 4, 1))
        s.add(school)
        s.flush()
        sid = school.school_id
        cls = Class(school_id=sid, grade=10, academic_year="2026-27")
        s.add(cls)
        s.flush()
        types = seed_assessment_types(s, sid)
        s.flush()
        topic_ids = {}
        for name in SUBJECT_NAMES[:subjects]:
            sub = Subject(school_id=sid, class_id=cls.class_id, name=name, final_max_marks=100)
            s.add(sub)
            s.flush()
            ids = []
            for d in range(2):
                dom = Domain(school_id=sid, subject_id=sub.subject_id, name="%s %d" % (name, d + 1), display_order=d)
                s.add(dom)
                s.flush()
                for t in range(4):
                    top = Topic(school_id=sid, domain_id=dom.domain_id, name="%s T%d.%d" % (name, d + 1, t + 1), exam_weight=0.125)
                    s.add(top)
                    s.flush()
                    ids.append(top.topic_id)
            topic_ids[sub.subject_id] = ids
        stu_rows = [dict(school_id=sid, erp_student_ref="LT-%05d" % i, name="Load %d" % i, admission_no="LT/%d" % i) for i in range(students)]
        s.execute(insert(Student), stu_rows)
        student_ids = [int(i) for i in s.scalars(select(Student.student_id).where(Student.school_id == sid).order_by(Student.student_id))]
        s.execute(insert(Enrolment), [dict(school_id=sid, student_id=i, class_id=cls.class_id, section="ABCD"[n % 4], academic_year="2026-27", status="active")
                                      for n, i in enumerate(student_ids)])
        ability = {i: rng.gauss(66, 14) for i in student_ids}
        score_rows = []
        for sub_id, tids in topic_ids.items():
            for k, tname in enumerate(TYPES):
                a = Assessment(school_id=sid, class_id=cls.class_id, subject_id=sub_id, type_id=types[tname].type_id, title="%d-%d" % (sub_id, k),
                               date=date(2026, 6, 1) + timedelta(days=21 * k), max_marks=20, status="published")
                s.add(a)
                s.flush()
                tagged = [tids[(k * 3 + j) % len(tids)] for j in range(4)]
                for i in student_ids:
                    for t in tagged:
                        mx = 5
                        score_rows.append(dict(school_id=sid, student_id=i, assessment_id=a.assessment_id, topic_id=t,
                                               marks_obtained=round(max(0, min(mx, rng.gauss(ability[i] / 100 * mx, 0.8))), 1), max_marks=mx))
        for i in range(0, len(score_rows), 5000):
            s.execute(insert(Score), score_rows[i:i + 5000])
        print("built school %d: %d students, %d subjects, %d score rows" % (sid, students, subjects, len(score_rows)))
        return sid


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--students", type=int, default=1000)
    ap.add_argument("--subjects", type=int, default=5)
    ap.add_argument("--school", type=int, help="time an existing load-test school instead of building one")
    a = ap.parse_args()
    init_db(get_engine())
    sid = a.school or build(a.students, a.subjects)
    t0 = time.time()
    with session_scope(school_id=sid) as s:
        rep = run_school(s, sid)
    dt = time.time() - t0
    print("recomputed %d students in %.1f s (%.1f ms each), config v%d, errors %d" % (rep.students, dt, 1000 * dt / max(rep.students, 1), rep.config_version, len(rep.errors)))
    print("target: 1000 students x 5 subjects in under 300 s -> %s" % ("PASS" if rep.students >= 1000 and dt < 300 else "n/a or FAIL"))


if __name__ == "__main__":
    main()
