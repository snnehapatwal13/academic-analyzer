"""Student requests for help or a short topic test (a proposed addition, not in the PRD).

The student asks; only a teacher can approve, and approving assigns practice through the normal intervention rules
(three active topics at most), so a request can never bypass the loop.
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import load_config
from app.engines.recommendation import rules_from_settings, topic_rule
from app.models import Domain, Recommendation, StudentRequest, Topic, Score
from app.services.interventions import InterventionError, assign
from app.services.pipeline import ACTIVE_STATUSES, active_topic_ids

KINDS = ("Help with this topic", "A short topic test")


def create_request(session: Session, school_id: int, student_id: int, topic_id: int, kind: str, message: Optional[str]) -> StudentRequest:
    if kind not in KINDS:
        raise InterventionError("Choose one of: %s" % ", ".join(KINDS))
    t = session.get(Topic, topic_id)
    if t is None or t.school_id != school_id:
        raise InterventionError("Topic not found")
    if not session.scalar(select(Score.score_id).where(Score.school_id == school_id, Score.student_id == student_id, Score.topic_id == topic_id).limit(1)):
        raise InterventionError("You can only ask about a topic you have been assessed on")
    r = StudentRequest(school_id=school_id, student_id=student_id, topic_id=topic_id, kind=kind, message=(message or "").strip()[:1000] or None, status="pending")
    session.add(r)
    session.flush()
    return r


def decide(session: Session, school_id: int, request_id: int, approve: bool, by: str, reason: Optional[str] = None) -> StudentRequest:
    r = session.get(StudentRequest, request_id)
    if r is None or r.school_id != school_id:
        raise InterventionError("Request not found")
    if r.status != "pending":
        raise InterventionError("This request was already %s" % r.status)
    if not approve:
        if not (reason or "").strip():
            raise InterventionError("Give the student a reason")
        r.status, r.reason = "declined", reason.strip()[:500]
    else:
        _, settings = load_config(session, school_id)
        if r.topic_id in active_topic_ids(session, school_id, r.student_id):
            raise InterventionError("This topic is already being practised")
        rec = session.scalar(select(Recommendation).where(Recommendation.school_id == school_id, Recommendation.student_id == r.student_id,
                                                          Recommendation.topic_id == r.topic_id, Recommendation.status == "open",
                                                          Recommendation.action_type.in_(("weak", "ni"))).order_by(Recommendation.rec_id.desc()))
        if rec is None:      # the topic is not a current priority: record a manual recommendation so the loop stays uniform
            from app.engines.performance import load_structure
            from app.engines.evidence import load_evidence, summarize_topics
            ev = load_evidence(session, school_id, r.student_id, load_structure(session, school_id))
            ts = summarize_topics(ev, settings).get(r.topic_id)
            rule = topic_rule(ts.pct if ts else 50.0, rules_from_settings(settings), settings)
            rec = Recommendation(school_id=school_id, student_id=r.student_id, topic_id=r.topic_id, priority_rank=None, action_type=rule.id,
                                 resource_ref="Student request %d" % r.request_id, status="open", as_of=datetime.utcnow())
            session.add(rec)
            session.flush()
        assign(session, school_id, rec.rec_id, by)
        r.status = "approved"
    r.decided_at = datetime.utcnow()
    return r
