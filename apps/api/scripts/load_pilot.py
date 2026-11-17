"""Load the synthetic pilot class (pilot/data/*.csv) into its own database and run a blind prediction test.

It never touches the demo database. Default target: data/pilot.db (override with DB_URL).

  1. Builds a school with Class 10-A, Mathematics and Science, the topic blueprint and 30 students.
  2. Loads assessments A1..A5 through the same service calls the screens use (create, import CSV, publish).
  3. Recomputes and records the predictions. The final exam is not loaded yet.
  4. Loads the held-out FINAL, then compares each student's prediction with what they actually scored.

Usage (from apps/api):  python -m scripts.load_pilot [--reset]
"""
from __future__ import annotations

import argparse
import csv
import os
import statistics
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "pilot" / "data"
os.environ.setdefault("DB_URL", "sqlite:///%s" % (ROOT / "data" / "pilot.db"))
(ROOT / "data").mkdir(exist_ok=True)

from sqlalchemy import select                                                      # noqa: E402

from app import security as sec                                                    # noqa: E402
from app.db import Base, get_engine, init_db, session_scope                        # noqa: E402
from app.deps import Ctx                                                           # noqa: E402
from app.models import (Guardian, Class, Domain, Membership, PredictionRecord, School, Student, Subject, TeacherAssignment,  # noqa: E402
                        Topic, User, AssessmentType)
from app.config import load_config, seed_assessment_types                          # noqa: E402
from app.services import curriculum, marks, people, sheets                         # noqa: E402
from app.services.academics import add_section, ensure_academic_year                            # noqa: E402
from app.services.pipeline import run_school                                       # noqa: E402

PASSWORD = os.environ.get("DEMO_PASSWORD", "Demo-Password-2026")
YEAR = "2026-27"
TYPE_NAME = {"class_test": "Class test", "mid_term": "Half Yearly", "final": "Yearly"}
SHEET_PREFIX = {"Mathematics": "maths", "Science": "science"}
LOGINS = [("admin@pilot.school", "Pilot Admin", "school_admin"), ("teacher@pilot.school", "Pilot Teacher", "teacher")]
FAMILY = [("S01", "student.s01@pilot.school", "parent.s01@pilot.school"),      # a strong student
          ("S10", "student.s10@pilot.school", "parent.s10@pilot.school"),      # a student who needs help
          ("S19", "student.s19@pilot.school", "parent.s19@pilot.school")]


def add_family_logins(session, sid: int) -> list:
    """A student login and a parent login for a few students. Safe to run again."""
    made = []
    for adm, s_email, p_email in FAMILY:
        stu = session.scalar(select(Student).where(Student.school_id == sid, Student.admission_no == adm))
        for email, name, role in ((s_email, "Student %s" % adm, "student"), (p_email, "Parent of %s" % adm, "parent")):
            if session.scalar(select(User).where(User.email == email)):
                continue
            u = User(email=email, name=name, password_hash=sec.hash_password(PASSWORD), status="active")
            session.add(u)
            session.flush()
            session.add(Membership(school_id=sid, user_id=u.user_id, role=role, student_id=stu.student_id if role == "student" else None))
            if role == "parent":
                session.add(Guardian(school_id=sid, user_id=u.user_id, student_id=stu.student_id, relationship="mother"))
            made.append(email)
    return made


def read(name: str):
    with open(DATA / name, newline="") as f:
        return list(csv.DictReader(f))


def build_school(session) -> tuple:
    setup = read("class_setup.csv")[0]
    school = School(name="Pilot School (synthetic data)", board=setup["school_board"], academic_year_start=date.fromisoformat(setup["academic_year_start_date"]))
    session.add(school)
    session.flush()
    sid = school.school_id
    ensure_academic_year(session, sid, YEAR)
    cls = Class(school_id=sid, grade=int(setup["class"]), academic_year=YEAR)
    session.add(cls)
    session.flush()
    seed_assessment_types(session, sid)
    load_config(session, sid)
    by_subject = defaultdict(list)
    for r in read("topic_blueprint.csv"):
        by_subject[r["subject"]].append((r["topic"], float(r["final_paper_weight_percent"]) / 100.0))
    for name, topics in by_subject.items():
        assert abs(sum(w for _, w in topics) - 1.0) < 1e-9, "%s weights must add to 100" % name
        sub = curriculum.add_subject(session, sid, cls.class_id, name, 100)
        dom = Domain(school_id=sid, subject_id=sub.subject_id, name="Syllabus", display_order=0)
        session.add(dom)
        session.flush()
        for tname, w in topics:
            session.add(Topic(school_id=sid, domain_id=dom.domain_id, name=tname, exam_weight=w))
    session.flush()
    add_section(session, sid, cls.class_id, setup["section"])
    for r in read("students.csv"):
        people.create_student(session, sid, cls.class_id, r["admission_no"], r["name"], r["section"])
    for email, name, role in LOGINS:
        u = User(email=email, name=name, password_hash=sec.hash_password(PASSWORD), status="active")
        session.add(u)
        session.flush()
        session.add(Membership(school_id=sid, user_id=u.user_id, role=role))
        if role == "teacher":
            session.add(TeacherAssignment(school_id=sid, user_id=u.user_id, class_id=cls.class_id, is_class_teacher=False))
    session.flush()
    return sid, cls.class_id


def load_assessment(session, sid: int, class_id: int, aid: str, ctx: Ctx) -> int:
    """Create, fill from the CSV and publish one assessment per subject. Returns how many sheets were published."""
    n = 0
    plan_rows = [r for r in read("assessment_max_marks.csv") if r["assessment_id"] == aid]
    for subject in ("Mathematics", "Science"):
        rows = [r for r in plan_rows if r["subject"] == subject]
        sub = session.scalar(select(Subject).where(Subject.school_id == sid, Subject.name == subject))
        topic_ids = {t.name: t.topic_id for t in session.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).where(Domain.subject_id == sub.subject_id))}
        plan = [(topic_ids[r["topic"]], float(r["maximum_marks"])) for r in rows if float(r["maximum_marks"]) > 0]
        typ = session.scalar(select(AssessmentType).where(AssessmentType.school_id == sid, AssessmentType.name == TYPE_NAME[rows[0]["assessment_type"]]))
        a = marks.create_assessment(session, ctx, class_id, sub.subject_id, typ.type_id, "%s - %s" % (rows[0]["assessment_name"], subject),
                                    date.fromisoformat(rows[0]["date"]), sum(m for _, m in plan), None, plan)
        text = (DATA / ("%s_%s.csv" % (SHEET_PREFIX[subject], aid.lower()))).read_text()
        res = sheets.import_marks(session, ctx, a["id"], text, commit=True)
        errors = [r for r in res.get("rows", []) if r.get("errors")]
        if errors:
            raise SystemExit("%s %s: %d rows were rejected, first: %s" % (aid, subject, len(errors), errors[0]))
        sheets.publish(session, ctx, a["id"])
        n += 1
    return n


def load_final(session, sid: int, class_id: int) -> None:
    """The final exam arrives the way the school's ERP delivers it: a published exam with one score row per student per topic."""
    from app.models import Assessment, Score
    plan_rows = [r for r in read("assessment_max_marks.csv") if r["assessment_id"] == "FINAL"]
    students = {s.admission_no: s.student_id for s in session.scalars(select(Student).where(Student.school_id == sid))}
    for subject in ("Mathematics", "Science"):
        rows = [r for r in plan_rows if r["subject"] == subject]
        sub = session.scalar(select(Subject).where(Subject.school_id == sid, Subject.name == subject))
        topic_ids = {t.name: t.topic_id for t in session.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).where(Domain.subject_id == sub.subject_id))}
        typ = session.scalar(select(AssessmentType).where(AssessmentType.school_id == sid, AssessmentType.name == TYPE_NAME["final"]))
        mx = {r["topic"]: float(r["maximum_marks"]) for r in rows}
        a = Assessment(school_id=sid, class_id=class_id, subject_id=sub.subject_id, type_id=typ.type_id, title="Final Examination - %s" % subject,
                       date=date.fromisoformat(rows[0]["date"]), max_marks=sum(mx.values()), erp_exam_ref="FINAL-%s" % subject.upper(), status="published")
        session.add(a)
        session.flush()
        for r in read("%s_final.csv" % SHEET_PREFIX[subject]):
            stu = students[r["admission_no"]]
            absent = r["absent"].strip().lower() == "yes"
            for topic, m in mx.items():
                got = 0.0 if absent or not r[topic].strip() else float(r[topic])
                session.add(Score(school_id=sid, student_id=stu, assessment_id=a.assessment_id, topic_id=topic_ids[topic], marks_obtained=got, max_marks=m, absent_flag=absent))
    session.flush()


def pct_by_student(session, sid: int, subject_id: int, assessment_title_prefix: str):
    """Actual percentage per student on the held-out final, from the scores that were published."""
    from app.models import Assessment, Score
    a = session.scalar(select(Assessment).where(Assessment.school_id == sid, Assessment.subject_id == subject_id, Assessment.title.like(assessment_title_prefix + "%")))
    total = defaultdict(float)
    for sc in session.scalars(select(Score).where(Score.assessment_id == a.assessment_id)):
        if sc.absent_flag:
            continue                                    # absent on the final: nothing to compare against
        total[sc.student_id] += sc.marks_obtained or 0.0
    return {s: 100.0 * v / a.max_marks for s, v in total.items()}, a.max_marks


def main(reset: bool, logins_only: bool = False) -> None:
    engine = get_engine()
    if logins_only:
        with session_scope(engine, bypass=True) as session:
            sid = session.scalar(select(School.school_id).where(School.name.like("Pilot School%")))
            print("added: %s" % (", ".join(add_family_logins(session, sid)) or "nothing (already there)"))
        return
    if reset:
        Base.metadata.drop_all(engine)
    init_db(engine)
    with session_scope(engine, bypass=True) as session:
        if session.scalar(select(School).where(School.name.like("Pilot School%"))):
            raise SystemExit("The pilot school is already loaded. Run with --reset to rebuild it.")
        sid, class_id = build_school(session)
        ctx = Ctx(school_id=sid, role="admin", user="Pilot loader")
        for aid in ("A1", "A2", "A3", "A4", "A5"):
            print("loaded %s: %d sheets published" % (aid, load_assessment(session, sid, class_id, aid, ctx)))
        add_family_logins(session, sid)
        rep = run_school(session, sid)
        print("recomputed %d students (errors %d)" % (rep.students, len(rep.errors)))
        subjects = {s.subject_id: s.name for s in session.scalars(select(Subject).where(Subject.school_id == sid))}
        names = {s.student_id: s.admission_no for s in session.scalars(select(Student).where(Student.school_id == sid))}
        preds = {}
        for p in session.scalars(select(PredictionRecord).where(PredictionRecord.school_id == sid, PredictionRecord.scenario == "official")):
            if p.subject_id is not None:
                preds[(p.student_id, p.subject_id)] = (p.predicted, p.low, p.high)
        print("predictions recorded before the final was loaded: %d" % len(preds))
        load_final(session, sid, class_id)
        out = ROOT / "pilot" / "results"
        out.mkdir(exist_ok=True)
        lines = [["subject", "student", "predicted", "low", "high", "actual_pct", "error", "inside_range"]]
        summary = []
        for sub_id, sub_name in subjects.items():
            actual, _ = pct_by_student(session, sid, sub_id, "Final Examination")
            errs, inside, rows = [], 0, 0
            for stu, act in sorted(actual.items(), key=lambda kv: names[kv[0]]):
                if (stu, sub_id) not in preds:
                    continue
                pr, lo, hi = preds[(stu, sub_id)]
                errs.append(abs(pr - act))
                ok = lo <= act <= hi
                inside += ok
                rows += 1
                lines.append([sub_name, names[stu], round(pr, 1), round(lo, 1), round(hi, 1), round(act, 1), round(pr - act, 1), "yes" if ok else "no"])
            summary.append((sub_name, rows, statistics.mean(errs), statistics.median(errs), max(errs), inside))
        with open(out / "prediction_vs_actual.csv", "w", newline="") as f:
            csv.writer(f).writerows(lines)
    print("\nBlind test: prediction made from A1-A5 only, compared with the held-out final (percent of the paper)")
    print("%-12s %8s %10s %10s %8s %14s" % ("subject", "students", "mean err", "median err", "max err", "actual in range"))
    for name, n, mean, med, mx, inside in summary:
        print("%-12s %8d %10.1f %10.1f %8.1f %9d/%d" % (name, n, mean, med, mx, inside, n))
    print("rows: %s" % (out / "prediction_vs_actual.csv"))
    print("logins (password %s): %s" % (PASSWORD, ", ".join([l[0] for l in LOGINS] + [e for f in FAMILY for e in f[1:]])))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--logins-only", action="store_true", help="only add the student and parent logins to an already loaded pilot")
    ap.add_argument("--reset", action="store_true", help="drop and recreate every table in the pilot database first")
    a = ap.parse_args()
    main(a.reset, a.logins_only)
