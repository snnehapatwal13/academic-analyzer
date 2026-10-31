"""Recompute results for a school (what the scheduler does after marks are published, and the nightly backfill).

Usage: python -m scripts.run_pipeline [--school 1] [--students 1,2,3]
"""
from __future__ import annotations

import argparse

from app.db import init_db, session_scope
from app.services.pipeline import run_school


def main(school_id: int = 1, student_ids=None) -> None:
    init_db()
    with session_scope(school_id=school_id) as session:
        rep = run_school(session, school_id, student_ids)
    print("recomputed %d students in %.1fs (config v%d), errors %d" % (rep.students, rep.seconds, rep.config_version, len(rep.errors)))
    for e in rep.errors:
        print("  !", e)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--school", type=int, default=1)
    p.add_argument("--students", help="comma separated student ids; default is everyone")
    a = p.parse_args()
    main(a.school, [int(x) for x in a.students.split(",")] if a.students else None)
