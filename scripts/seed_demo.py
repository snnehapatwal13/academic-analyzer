"""Create analytics.db with a demo school (CBSE, Class 10), Student A and ~30 random students.

Usage: python -m scripts.seed_demo [--reset] [--students N]
"""
from __future__ import annotations

import argparse
from pathlib import Path

from sqlalchemy import select

from app.db import Base, get_engine, init_db, session_scope
from app.models import Class, School
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from app.services.pipeline import run_school
from scripts.demo_data import build_rows, merge_rows, write_csvs

SCHOOL_ID = 1
ERP_DIR = Path("data/erp")


def main(reset: bool = False, n_students: int = 11) -> None:
    engine = get_engine()
    if reset:
        Base.metadata.drop_all(engine)
    init_db(engine)
    write_csvs(ERP_DIR, merge_rows(build_rows(n_random=n_students, grade=10), build_rows(n_random=8, grade=9)))
    with session_scope(engine) as session:
        for grade in (9, 10):                      # a class is a grade in an academic year; sections are only a filter
            if session.scalar(select(Class).where(Class.school_id == SCHOOL_ID, Class.grade == grade)) is None:
                clone_template_to_school(session, SCHOOL_ID, "CBSE", grade=grade, academic_year="2026-27", school_name="Demo School")
        res = sync_school(session, SCHOOL_ID, CsvErpSource(ERP_DIR))
        session.flush()
        rep = run_school(session, SCHOOL_ID)
    print(f"students +{res.students_added}, assessments +{res.assessments_added}, "
          f"scores +{res.scores_added} (updated {res.scores_updated}), errors {len(res.errors)}")
    print("recomputed %d students in %.1fs (config v%d), errors %d" % (rep.students, rep.seconds, rep.config_version, len(rep.errors)))
    for e in res.errors[:10]:
        print("  !", e)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--reset", action="store_true", help="drop and recreate all tables first")
    p.add_argument("--students", type=int, default=11)
    a = p.parse_args()
    main(a.reset, a.students)
