"""Adds a few sample student requests (pending, declined, approved) so Admin -> Student requests has something to show.

Additive and safe to re-run: skipped when a student already has a request for that topic.
Usage: python -m scripts.seed_requests
"""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select

from app.db import get_engine, init_db, session_scope
from app.models import Score, StudentRequest

SCHOOL_ID = 1
PLAN = [  # (status, kind, message, reason)
    ("pending", "Help with this topic", "I keep getting these questions wrong. Can someone explain it again?", None),
    ("pending", "A short topic test", "I revised this over the weekend and would like to try a quick test.", None),
    ("pending", "Help with this topic", None, None),
    ("pending", "A short topic test", "Can I retake this before the next class test?", None),
    ("declined", "A short topic test", "Please give me a test on this.", "You are already practising three topics. Finish one first."),
    ("approved", "Help with this topic", "I find this topic hard.", None),
]


def main() -> None:
    engine = get_engine()
    init_db(engine)
    added = 0
    with session_scope(engine, bypass=True) as s:
        pairs = s.execute(select(Score.student_id, Score.topic_id).where(Score.school_id == SCHOOL_ID).distinct().order_by(Score.student_id, Score.topic_id)).all()
        seen_students: set[int] = set()
        picks = []
        for sid, tid in pairs:                         # one request per student, spread over different students
            if sid not in seen_students:
                seen_students.add(sid)
                picks.append((sid, tid))
        step = max(1, len(picks) // len(PLAN))
        for i, (status, kind, msg, reason) in enumerate(PLAN):
            if i * step >= len(picks):
                break
            sid, tid = picks[i * step]
            if s.scalar(select(StudentRequest.request_id).where(StudentRequest.school_id == SCHOOL_ID, StudentRequest.student_id == sid, StudentRequest.topic_id == tid)):
                continue
            made = datetime.utcnow() - timedelta(days=i + 1, hours=i)
            s.add(StudentRequest(school_id=SCHOOL_ID, student_id=sid, topic_id=tid, kind=kind, message=msg, status=status, reason=reason,
                                 created_at=made, decided_at=None if status == "pending" else made + timedelta(hours=5)))
            added += 1
    print("added requests:", added)


if __name__ == "__main__":
    main()
