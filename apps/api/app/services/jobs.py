"""Job runner: recompute without blocking the caller (the ERP, or a teacher saving marks).

Locally jobs run on one background thread. The interface is deliberately tiny so Celery or RQ + Redis can replace it
in production without touching callers: enqueue(fn, *args) -> job id, status(job id) -> dict.
"""
from __future__ import annotations

import itertools
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Callable, Dict, List, Optional

from app.db import session_scope
from app.services.pipeline import run_school


class JobRunner:
    def __init__(self, synchronous: bool = False):
        self.synchronous = synchronous
        self._pool = None if synchronous else ThreadPoolExecutor(max_workers=1)
        self._ids = itertools.count(1)
        self._jobs: Dict[int, dict] = {}
        self._lock = threading.Lock()

    def enqueue(self, name: str, fn: Callable[[], dict], school_id: int) -> int:
        jid = next(self._ids)
        job = dict(id=jid, name=name, school_id=school_id, status="queued", queued_at=datetime.utcnow().isoformat() + "Z", seconds=None, result=None, error=None)
        with self._lock:
            self._jobs[jid] = job

        def run():
            job["status"] = "running"
            t0 = time.time()
            try:
                job["result"] = fn()
                job["status"] = "done"
            except Exception as e:  # noqa: BLE001 - surfaced through status()
                job["status"], job["error"] = "failed", str(e)
            job["seconds"] = round(time.time() - t0, 2)

        if self.synchronous:
            run()
        else:
            self._pool.submit(run)
        return jid

    def status(self, jid: int, school_id: int) -> Optional[dict]:
        j = self._jobs.get(jid)
        return j if j and j["school_id"] == school_id else None

    def recent(self, school_id: int, limit: int = 20) -> List[dict]:
        return sorted((j for j in self._jobs.values() if j["school_id"] == school_id), key=lambda j: -j["id"])[:limit]


_runner: Optional[JobRunner] = None


def get_runner() -> JobRunner:
    global _runner
    if _runner is None:
        _runner = JobRunner()
    return _runner


def set_runner(r: Optional[JobRunner]) -> None:
    global _runner
    _runner = r


def recompute_job(school_id: int, student_ids: Optional[List[int]] = None) -> dict:
    from sqlalchemy import select as _sel
    from app.models import Student as _Student
    with session_scope(school_id=school_id) as session:
        rep = run_school(session, school_id, student_ids)
        # after recompute, send in-app notifications for newly High-risk students
        try:
            from app.services.notifications import notify_high_risk
            ids = student_ids or [int(i) for i in session.scalars(
                _sel(_Student.student_id).where(_Student.school_id == school_id)
            ).all()]
            notify_high_risk(session, school_id, ids)
        except Exception:  # noqa: BLE001 — notifications must never break recompute
            pass
    return dict(students=rep.students, seconds=round(rep.seconds, 2), config_version=rep.config_version, errors=rep.errors)
