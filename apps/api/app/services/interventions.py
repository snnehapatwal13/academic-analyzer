"""Intervention lifecycle (FR-14, FR-15): recommended -> Assigned -> In progress -> Completed -> Reassessed.

Completing an intervention creates an ordinary assessment of type 'Reassessment' (weight 1.0, topic-only). Entering its
result writes the score row, marks the intervention Reassessed and recomputes the student, so the prediction moves.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import load_config
from app.engines.evidence import REASSESSMENT
from app.models import (Assessment, AssessmentType, Domain, Enrolment, Intervention, PredictionRecord, Recommendation, Score, Subject, Topic)
from app.services.pipeline import ACTIVE_STATUSES, active_topic_ids, run_student


class InterventionError(ValueError):
    """A rule of the loop was broken; the message is safe to show to the teacher."""


def _get(session: Session, model, school_id: int, pk: int):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        raise InterventionError("%s %s not found" % (model.__name__, pk))
    return obj


def assign(session: Session, school_id: int, rec_id: int, assigned_by: str, start: Optional[date] = None,
           due: Optional[date] = None) -> Intervention:
    rec = _get(session, Recommendation, school_id, rec_id)
    if rec.topic_id is None:
        raise InterventionError("Only topic recommendations can be assigned as practice")
    if rec.status != "open":
        raise InterventionError("This recommendation is no longer open")
    _, settings = load_config(session, school_id)
    active = active_topic_ids(session, school_id, rec.student_id)
    if rec.topic_id in active:
        raise InterventionError("This topic is already being practised")
    if len(active) >= settings.recommendation.max_active_topics:
        raise InterventionError("The student already has %d active topics. Finish one first." % settings.recommendation.max_active_topics)
    start = start or date.today()
    due = due or start + timedelta(days=settings.recommendation.cycle_days)
    if due < start:
        raise InterventionError("The due date must be on or after the start date")
    iv = Intervention(school_id=school_id, rec_id=rec.rec_id, student_id=rec.student_id, assigned_by=assigned_by,
                      status="assigned", start_date=start, due_date=due)
    rec.status = "accepted"
    session.add(iv)
    session.flush()
    return iv


def _transition(session: Session, school_id: int, intervention_id: int, frm: str, to: str) -> Intervention:
    iv = _get(session, Intervention, school_id, intervention_id)
    if iv.status != frm:
        raise InterventionError("Cannot move an intervention from %s to %s" % (iv.status, to))
    iv.status = to
    return iv


def start(session: Session, school_id: int, intervention_id: int) -> Intervention:
    return _transition(session, school_id, intervention_id, "assigned", "in_progress")


def complete(session: Session, school_id: int, intervention_id: int, today: Optional[date] = None) -> Intervention:
    iv = _transition(session, school_id, intervention_id, "in_progress", "completed")
    rec = _get(session, Recommendation, school_id, iv.rec_id)
    topic = _get(session, Topic, school_id, rec.topic_id)
    domain = _get(session, Domain, school_id, topic.domain_id)
    subject = _get(session, Subject, school_id, domain.subject_id)
    atype = session.scalar(select(AssessmentType).where(AssessmentType.school_id == school_id, AssessmentType.name == REASSESSMENT))
    if atype is None:
        raise InterventionError("The school has no 'Reassessment' assessment type")
    today = today or date.today()
    enr = session.scalar(select(Enrolment).where(Enrolment.school_id == school_id, Enrolment.student_id == iv.student_id,
                                                 Enrolment.class_id == subject.class_id, Enrolment.status == "active"))
    # A one-student sheet for the marks grid, in the student's section so the right teacher can reach it. Publishing it closes the loop.
    a = Assessment(school_id=school_id, class_id=subject.class_id, subject_id=subject.subject_id, type_id=atype.type_id,
                   title="Reassessment · %s" % topic.name, date=today, max_marks=15, erp_exam_ref=None, plan=[[topic.topic_id, 15.0]], status="draft",
                   sections=[enr.section] if enr is not None and enr.section else None, created_by=iv.assigned_by or "practice loop", for_student_id=iv.student_id)
    session.add(a)
    session.flush()
    iv.reassessment_id = a.assessment_id
    iv.completed_at = datetime.combine(today, datetime.min.time())
    return iv


def record_result(session: Session, school_id: int, intervention_id: int, marks_obtained: float, max_marks: float,
                  now: Optional[datetime] = None) -> dict:
    """Write the reassessment marks in one call (used by the prototype UI), close the loop and recompute. Returns the subject prediction before and after.
    The marks grid does the same through publishing the reassessment sheet."""
    iv = _get(session, Intervention, school_id, intervention_id)
    if iv.status != "completed" or iv.reassessment_id is None:
        raise InterventionError("The practice must be marked completed before entering the result")
    if not (max_marks > 0 and 0 <= marks_obtained <= max_marks):
        raise InterventionError("Marks must be between 0 and the maximum")
    rec = _get(session, Recommendation, school_id, iv.rec_id)
    a = _get(session, Assessment, school_id, iv.reassessment_id)
    before = _latest(session, school_id, iv.student_id, a.subject_id)
    a.max_marks = max_marks
    a.plan, a.status, a.published_at, a.published_by = [[rec.topic_id, float(max_marks)]], "published", now or datetime.utcnow(), iv.assigned_by
    session.add(Score(school_id=school_id, student_id=iv.student_id, assessment_id=a.assessment_id, topic_id=rec.topic_id,
                      marks_obtained=marks_obtained, max_marks=max_marks, absent_flag=False))
    out = close_loop(session, school_id, iv, rec, a, before, now)
    return dict(before=out["before"], after=out["after"], subject_id=a.subject_id)


def close_loop(session: Session, school_id: int, iv: Intervention, rec: Recommendation, a: Assessment, before: Optional[PredictionRecord],
               now: Optional[datetime] = None) -> dict:
    """The reassessment marks are in as scores: mark the practice reassessed, recompute the student now and record topic and prediction before/after."""
    iv.status = "reassessed"
    rec.status = "done"
    session.flush()
    res = run_student(session, school_id, iv.student_id, now=now)
    after = _latest(session, school_id, iv.student_id, a.subject_id)
    ts = res.topics.get(rec.topic_id)
    pj = lambda p: None if p is None else dict(predicted=p.predicted, low=p.low, high=p.high, risk=p.risk, confidence=p.confidence)
    iv.result = dict(topic_before=None if ts is None else round(ts.pct_regular, 1), topic_after=None if ts is None or ts.reassessed_pct is None else round(ts.reassessed_pct, 1),
                     before=pj(before), after=pj(after), shift=round(after.factors.get("shift", 0.0), 2) if after and after.factors else 0.0)
    return dict(before=before, after=after, result=iv.result)


def loop_for_sheet(session: Session, school_id: int, assessment_id: int) -> Optional[Intervention]:
    """The practice that is waiting for this reassessment sheet, if any."""
    iv = session.scalar(select(Intervention).where(Intervention.school_id == school_id, Intervention.reassessment_id == assessment_id))
    return iv if iv is not None and iv.status == "completed" else None


def _latest(session: Session, school_id: int, student_id: int, subject_id: Optional[int]) -> Optional[PredictionRecord]:
    q = select(PredictionRecord).where(PredictionRecord.school_id == school_id, PredictionRecord.student_id == student_id,
                                       PredictionRecord.scenario == "official")
    q = q.where(PredictionRecord.subject_id == subject_id) if subject_id is not None else q.where(PredictionRecord.subject_id.is_(None))
    return session.scalars(q.order_by(PredictionRecord.as_of.desc(), PredictionRecord.pred_id.desc()).limit(1)).first()
