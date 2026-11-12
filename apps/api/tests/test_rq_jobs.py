"""PLAN 5.2: jobs on Redis + RQ with retry and a dead-letter list. Needs a Redis on localhost (REDIS_TEST_URL, default db 15); skipped otherwise."""
import os

import pytest

redis = pytest.importorskip("redis")
from rq import SimpleWorker  # noqa: E402

from app.services import jobs as jobsmod  # noqa: E402
from app.services.jobs import RqJobRunner, recompute_job  # noqa: E402
from tests.test_api import STAFF, api  # noqa: E402,F401  (the shared fixture)

URL = os.environ.get("REDIS_TEST_URL", "redis://localhost:6379/15")


def _conn():
    c = redis.Redis.from_url(URL)
    try:
        c.ping()
    except redis.exceptions.ConnectionError:
        pytest.skip("no Redis at " + URL)
    return c


@pytest.fixture()
def runner():
    c = _conn()
    c.flushdb()
    r = RqJobRunner(connection=c, queue_name="analytics-test", retry_intervals=[0, 0])
    yield r
    c.flushdb()


def work(r):
    SimpleWorker([r.queue], connection=r.redis).work(burst=True)


def flaky(key, fail_times):
    """Fails the first `fail_times` runs, then succeeds."""
    n = redis.Redis.from_url(URL).incr(key)
    if n <= fail_times:
        raise RuntimeError("boom %d" % n)
    return dict(attempts=int(n))


def always_fails():
    raise ValueError("this one never works")


def test_a_recompute_runs_on_the_worker_and_reports_back(api, runner):
    c, ids = api
    jid = runner.enqueue("recompute: test", recompute_job, 1, 1, [ids["a"]])
    assert runner.status(jid, 1)["status"] == "queued"
    work(runner)
    st = runner.status(jid, 1)
    assert st["status"] == "done" and st["result"]["students"] == 1 and st["seconds"] is not None
    assert st["name"] == "recompute: test"


def test_other_schools_cannot_see_the_job(runner):
    jid = runner.enqueue("x", flaky, 1, "k-iso", 0)
    assert runner.status(jid, 2) is None and runner.recent(2) == []
    assert [j["id"] for j in runner.recent(1)] == [jid]


def test_a_failing_job_is_retried_then_succeeds(runner):
    jid = runner.enqueue("flaky", flaky, 1, "k-flaky", 2)
    work(runner)
    st = runner.status(jid, 1)
    assert st["status"] == "done" and st["result"] == {"attempts": 3}      # failed twice, third attempt worked


def test_a_job_that_keeps_failing_is_dead_lettered_and_can_be_retried(runner):
    jid = runner.enqueue("hopeless", always_fails, 1)
    work(runner)
    st = runner.status(jid, 1)
    assert st["status"] == "failed" and "never works" in st["error"]
    assert runner.counts()["failed"] == 1
    assert runner.retry(jid, 2) is None                                      # not another school's to retry
    assert runner.retry(jid, 1)["status"] in ("queued", "running")           # back on the queue
    assert runner.counts()["failed"] == 0 and runner.counts()["queued"] == 1


def test_recent_lists_newest_first_and_counts_follow_the_queue(runner):
    a = runner.enqueue("first", flaky, 1, "k-a", 0)
    b = runner.enqueue("second", flaky, 1, "k-b", 0)
    assert [j["id"] for j in runner.recent(1)] == [b, a]
    assert runner.counts() == dict(queued=2, running=0, failed=0)
    work(runner)
    assert runner.counts() == dict(queued=0, running=0, failed=0)


def test_nightly_queues_one_recompute_per_school(api, runner):
    from app import scheduler
    queued = scheduler.enqueue_nightly(runner)
    assert len(queued) == 2                                                  # the fixture has schools 1 and 2
    work(runner)
    assert all(runner.status(j, s)["status"] == "done" for j, s in zip(queued, (1, 2)))


def test_the_clock_math_for_the_nightly_run():
    from datetime import datetime
    from app.scheduler import seconds_until
    assert seconds_until("02:00", datetime(2026, 10, 31, 1, 0)) == 3600
    assert seconds_until("02:00", datetime(2026, 10, 31, 3, 0)) == 23 * 3600


def test_the_retry_endpoint_needs_the_redis_runner(api):
    c, _ = api
    assert c.post("/jobs/1/retry", headers={"X-Role": "admin", "X-School-Id": "1", "X-User": "P"}).status_code == 404       # thread runner: nothing to retry


def test_health_reports_the_queue(api, runner, monkeypatch):
    c, _ = api
    jobsmod.set_runner(runner)
    runner.enqueue("x", flaky, 1, "k-h", 0)
    body = c.get("/health").json()
    assert body["jobs"] == dict(queued=1, running=0, failed=0) and body["status"] == "ok"
