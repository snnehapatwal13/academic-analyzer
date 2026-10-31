"""Create analytics.db with a demo school (CBSE, Class 10), Student A and ~30 random students.

Usage: python -m scripts.seed_demo [--reset] [--students N]
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path

from sqlalchemy import select

from app.db import Base, get_engine, init_db, session_scope
from app import security as sec
from app.models import Class, Guardian, Membership, School, Student, TeacherAssignment, User
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from app.services.pipeline import run_school
from scripts.demo_data import build_rows, merge_rows, write_csvs

SCHOOL_ID = 1
DEMO_PASSWORD = os.environ.get("DEMO_PASSWORD", "Demo-Password-2026")
DEMO_USERS = [        # email, name, role, student ERP ref the login belongs to
    ("admin@demo.school", "Priya Sharma", "school_admin", None),
    ("teacher@demo.school", "Kavita Rao", "teacher", None),
    ("student.a@demo.school", "Student A", "student", "STU-A"),
    ("parent.a@demo.school", "Parent of Student A", "parent", "STU-A"),
]
ERP_DIR = Path("data/erp")


def seed_users(session) -> None:
    """Demo logins for every role. Never create them with a known password in production."""
    if os.environ.get("APP_ENV") == "production":
        print("APP_ENV=production: demo users were not created")
        return
    if session.scalar(select(User).where(User.email == "owner@demo.platform")) is None:      # the platform owner: no school, creates schools
        session.add(User(email="owner@demo.platform", name="Platform Owner", password_hash=sec.hash_password(DEMO_PASSWORD), is_super_admin=True))
    for email, name, role, ref in DEMO_USERS:
        user = session.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(email=email, name=name, password_hash=sec.hash_password(DEMO_PASSWORD), status="active")
            session.add(user)
            session.flush()
        stu = session.scalar(select(Student).where(Student.school_id == SCHOOL_ID, Student.erp_student_ref == ref)) if ref else None
        if session.scalar(select(Membership).where(Membership.user_id == user.user_id, Membership.school_id == SCHOOL_ID, Membership.role == role)) is None:
            session.add(Membership(school_id=SCHOOL_ID, user_id=user.user_id, role=role, student_id=stu.student_id if role == "student" and stu else None))
        if role == "teacher":                      # the demo teacher teaches every class (a teacher with no assignments sees nothing)
            for cls in session.scalars(select(Class).where(Class.school_id == SCHOOL_ID)):
                if session.scalar(select(TeacherAssignment).where(TeacherAssignment.user_id == user.user_id, TeacherAssignment.class_id == cls.class_id)) is None:
                    session.add(TeacherAssignment(school_id=SCHOOL_ID, user_id=user.user_id, class_id=cls.class_id, is_class_teacher=False))
        if role == "parent" and stu and session.scalar(select(Guardian).where(Guardian.user_id == user.user_id, Guardian.student_id == stu.student_id)) is None:
            session.add(Guardian(school_id=SCHOOL_ID, user_id=user.user_id, student_id=stu.student_id, relationship="mother"))


def main(reset: bool = False, n_students: int = 11) -> None:
    engine = get_engine()
    if reset:
        Base.metadata.drop_all(engine)
    init_db(engine)
    write_csvs(ERP_DIR, merge_rows(build_rows(n_random=n_students, grade=10), build_rows(n_random=8, grade=9)))
    with session_scope(engine, bypass=True) as session:      # one tool, several schools: no single school to bind to
        for grade in (9, 10):                      # a class is a grade in an academic year; sections are only a filter
            if session.scalar(select(Class).where(Class.school_id == SCHOOL_ID, Class.grade == grade)) is None:
                clone_template_to_school(session, SCHOOL_ID, "CBSE", grade=grade, academic_year="2026-27", school_name="Demo School")
        res = sync_school(session, SCHOOL_ID, CsvErpSource(ERP_DIR))
        session.flush()
        seed_users(session)
        rep = run_school(session, SCHOOL_ID)
    print(f"students +{res.students_added}, assessments +{res.assessments_added}, "
          f"scores +{res.scores_added} (updated {res.scores_updated}), errors {len(res.errors)}")
    print("recomputed %d students in %.1fs (config v%d), errors %d" % (rep.students, rep.seconds, rep.config_version, len(rep.errors)))
    print("demo logins (password: %s): %s" % (DEMO_PASSWORD, ", ".join(["owner@demo.platform"] + [u[0] for u in DEMO_USERS])))
    for e in res.errors[:10]:
        print("  !", e)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--reset", action="store_true", help="drop and recreate all tables first")
    p.add_argument("--students", type=int, default=11)
    a = p.parse_args()
    main(a.reset, a.students)
