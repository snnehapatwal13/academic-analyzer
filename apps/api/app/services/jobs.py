"""Job runner: recompute without blocking the caller (the ERP, or a teacher saving marks).

Two runners share one tiny interface, enqueue(name, fn, school_id, *args) -> job id, status(job id, school_id) -> dict:
  * JobRunner     jobs run on one background thread in the API process (local development, tests);
  * RqJobRunner   jobs go to Redis and run in a separate worker process (`python -m app.worker`), with retries and a
                  dead-letter list. Chosen automatically when REDIS_URL is set.
`fn` must be a module-level function (the worker imports it by name), never a lambda.
"""
from __future__ import annotations

import itertools
import os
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

    def enqueue(self, name: str, fn: Callable[..., dict], school_id: int, *args) -> int:
        jid = next(self._ids)
        job = dict(id=jid, name=name, school_id=school_id, status="queued", queued_at=datetime.utcnow().isoformat() + "Z", seconds=None, result=None, error=None)
        with self._lock:
            self._jobs[jid] = job

        def run():
            job["status"] = "running"
            t0 = time.time()
            try:
                job["result"] = fn(*args)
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

    def counts(self) -> dict:
        return dict(queued=sum(1 for j in self._jobs.values() if j["status"] == "queued"),
                    running=sum(1 for j in self._jobs.values() if j["status"] == "running"),
                    failed=sum(1 for j in self._jobs.values() if j["status"] == "failed"))

    def retry(self, jid: int, school_id: int) -> Optional[dict]:
        return None          # failed jobs are only kept (and retryable) with the Redis runner


_runner: Optional[JobRunner] = None


def get_runner() -> JobRunner:
    global _runner
    if _runner is None:
        _runner = RqJobRunner() if os.environ.get("REDIS_URL") else JobRunner()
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


def sync_job(school_id: int, exam_refs: Optional[List[str]] = None) -> dict:
    """Read-only pull from the configured ERP, then recompute the students whose marks changed."""
    from app.services.erp_sources import source_from_env
    from app.services.erp_sync import sync_school
    source = source_from_env()
    with session_scope(school_id=school_id) as session:
        res = sync_school(session, school_id, source, exam_refs)
        changed = sorted(res.changed_student_ids)
    out = dict(students_added=res.students_added, students_linked=res.students_linked, sections_added=res.sections_added,
               assessments_added=res.assessments_added, scores_added=res.scores_added, scores_updated=res.scores_updated,
               errors=res.errors, recomputed=0)
    if changed or exam_refs is None:
        out["recompute"] = recompute_job(school_id, changed or None)
        out["recomputed"] = out["recompute"]["students"]
    return out


def nightly_job(school_id: int) -> dict:
    """The per-school full recompute that runs every night (see app/scheduler.py)."""
    return recompute_job(school_id)


# ----------------------------------------------------------------------------------------------- Redis + RQ
QUEUE_NAME = "analytics"
RETRY_INTERVALS = [10, 60, 300]          # seconds before the 1st, 2nd and 3rd retry; after that the job is dead-lettered
JOB_TIMEOUT = 30 * 60
KEEP_RESULTS = 24 * 3600
KEEP_FAILURES = 14 * 24 * 3600


class RqJobRunner:
    """Jobs on a Redis queue, run by `python -m app.worker`. A failed job is retried on a back-off; once the retries are used up it
    stays in RQ's failed registry (the dead-letter list) with its error, where an admin can retry it or leave it."""

    def __init__(self, redis_url: Optional[str] = None, queue_name: str = QUEUE_NAME, retry_intervals: Optional[List[int]] = None, connection=None):
        import redis
        from rq import Queue
        self.redis = connection or redis.Redis.from_url(redis_url or os.environ["REDIS_URL"])
        self.queue_name = queue_name
        self.queue = Queue(queue_name, connection=self.redis)
        self.retry_intervals = RETRY_INTERVALS if retry_intervals is None else retry_intervals
        self._prefix = "aa:%s:" % queue_name

    def _jobs_key(self, school_id: int) -> str:
        return "%sschool:%d:jobs" % (self._prefix, school_id)

    def enqueue(self, name: str, fn: Callable[..., dict], school_id: int, *args) -> int:
        from rq import Retry
        jid = int(self.redis.incr(self._prefix + "seq"))
        self.redis.hset("%sjob:%d" % (self._prefix, jid), mapping=dict(name=name, school_id=school_id, queued_at=datetime.utcnow().isoformat() + "Z"))
        self.redis.expire("%sjob:%d" % (self._prefix, jid), KEEP_FAILURES)
        self.redis.zadd(self._jobs_key(school_id), {str(jid): jid})
        self.queue.enqueue(fn, *args, job_id=str(jid), job_timeout=JOB_TIMEOUT, result_ttl=KEEP_RESULTS, failure_ttl=KEEP_FAILURES,
                           retry=Retry(max=len(self.retry_intervals), interval=self.retry_intervals) if self.retry_intervals else None)
        return jid

    def _meta(self, jid: int) -> dict:
        return {k.decode(): v.decode() for k, v in self.redis.hgetall("%sjob:%d" % (self._prefix, jid)).items()}

    def _describe(self, jid: int, meta: dict) -> dict:
        from rq.exceptions import NoSuchJobError
        from rq.job import Job
        out = dict(id=jid, name=meta.get("name"), school_id=int(meta["school_id"]), queued_at=meta.get("queued_at"), seconds=None, result=None, error=None)
        try:
            job = Job.fetch(str(jid), connection=self.redis)
        except NoSuchJobError:
            return dict(out, status="expired")
        st = job.get_status(refresh=True)
        out["status"] = {"queued": "queued", "scheduled": "queued", "deferred": "queued", "started": "running", "finished": "done", "failed": "failed",
                         "stopped": "failed", "canceled": "failed"}.get(st.value if hasattr(st, "value") else str(st), "queued")
        if job.started_at and job.ended_at:
            out["seconds"] = round((job.ended_at - job.started_at).total_seconds(), 2)
        if out["status"] == "done":
            out["result"] = job.return_value() if hasattr(job, "return_value") else job.result
        elif out["status"] == "failed":
            out["error"] = (job.latest_result().exc_string if hasattr(job, "latest_result") and job.latest_result() else "") or "failed"
            out["error"] = out["error"].strip().splitlines()[-1] if out["error"].strip() else "failed"
        if job.retries_left is not None and out["status"] == "queued" and job.meta.get("failures"):
            out["note"] = "retrying (%s left)" % job.retries_left
        return out

    def status(self, jid: int, school_id: int) -> Optional[dict]:
        meta = self._meta(jid)
        if not meta or int(meta["school_id"]) != school_id:
            return None
        return self._describe(jid, meta)

    def recent(self, school_id: int, limit: int = 20) -> List[dict]:
        ids = [int(i) for i in self.redis.zrevrange(self._jobs_key(school_id), 0, limit - 1)]
        return [self._describe(i, m) for i in ids if (m := self._meta(i))]

    def counts(self) -> dict:
        from rq.registry import FailedJobRegistry, StartedJobRegistry
        return dict(queued=self.queue.count, running=StartedJobRegistry(queue=self.queue).count, failed=FailedJobRegistry(queue=self.queue).count)

    def retry(self, jid: int, school_id: int) -> Optional[dict]:
        """Put a dead-lettered job back on the queue. None if it is not one of this school's failed jobs."""
        from rq.registry import FailedJobRegistry
        meta = self._meta(jid)
        if not meta or int(meta["school_id"]) != school_id:
            return None
        reg = FailedJobRegistry(queue=self.queue)
        if str(jid) not in reg.get_job_ids():
            return None
        reg.requeue(str(jid))
        return self._describe(jid, meta)
