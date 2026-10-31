"""Nightly full recompute of every school: `python -m app.scheduler` (needs REDIS_URL; runs until stopped).

A small loop rather than cron so it ships in the same container image. NIGHTLY_AT is the local time, HH:MM (default 02:00).
"""
from __future__ import annotations

import os
import time
from datetime import datetime, timedelta
from typing import List

from sqlalchemy import select

from app.db import session_scope
from app.models import School
from app.services.jobs import get_runner, nightly_job


def enqueue_nightly(runner=None) -> List[int]:
    """Queue one recompute per school; returns the job ids."""
    runner = runner or get_runner()
    with session_scope(bypass=True) as session:           # lists every school: the one tool that spans them
        ids = [int(i) for i in session.scalars(select(School.school_id).order_by(School.school_id))]
    return [runner.enqueue("nightly recompute", nightly_job, sid, sid) for sid in ids]


def seconds_until(hhmm: str, now: datetime = None) -> float:
    now = now or datetime.now()
    h, m = (int(x) for x in hhmm.split(":"))
    nxt = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if nxt <= now:
        nxt += timedelta(days=1)
    return (nxt - now).total_seconds()


def main() -> None:
    at = os.environ.get("NIGHTLY_AT", "02:00")
    while True:
        time.sleep(seconds_until(at))
        enqueue_nightly()


if __name__ == "__main__":
    main()
