"""The background worker: `python -m app.worker` (needs REDIS_URL). Runs the recompute, sync and nightly jobs the API queues."""
from __future__ import annotations

import os

import redis
from rq import Queue, Worker

from app.db import init_db
from app.services.jobs import QUEUE_NAME


def main() -> None:
    init_db()
    conn = redis.Redis.from_url(os.environ["REDIS_URL"])
    Worker([Queue(QUEUE_NAME, connection=conn)], connection=conn).work(with_scheduler=True)


if __name__ == "__main__":
    main()
