from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import Ctx, get_ctx, get_session, staff_only
from app.scope import allowed_student_ids, require_class, require_student
from app.services.dashboard import scoped_ids
from app.models import Domain, Enrolment, Intervention, Recommendation, Student, Subject, Topic
from app.services import interventions as svc

router = APIRouter(prefix="/interventions", tags=["interventions"])


class AssignIn(BaseModel):
    rec_id: int
    start_date: Optional[date] = None
    due_date: Optional[date] = None


class PatchIn(BaseModel):
    action: str = Field(pattern="^(start|complete|result)$")
    marks_obtained: Optional[float] = None
    max_marks: Optional[float] = None
    on: Optional[date] = Field(None, description="the day the practice was completed; defaults to today")


def _row(session: Session, i: Intervention, rec: Recommendation, stu: Student, topic: Optional[Topic], subj: Optional[Subject]) -> dict:
    return dict(id=i.intervention_id, rec_id=i.rec_id, student_id=i.student_id, student=stu.name, topic_id=rec.topic_id, topic=topic.name if topic else None,
                subject=subj.name if subj else None, rule_id=rec.action_type, status=i.status, assigned_by=i.assigned_by,
                start_date=i.start_date.isoformat() if i.start_date else None, due_date=i.due_date.isoformat() if i.due_date else None,
                completed_at=i.completed_at.isoformat() if i.completed_at else None, reassessment_id=i.reassessment_id, result=i.result)


@router.get("")
def list_interventions(class_id: Optional[int] = Query(None), status: Optional[str] = None, section: Optional[str] = Query(None, description="only this section of the class"), ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    q = (select(Intervention, Recommendation, Student, Topic, Subject)
         .join(Recommendation, Recommendation.rec_id == Intervention.rec_id).join(Student, Student.student_id == Intervention.student_id)
         .outerjoin(Topic, Topic.topic_id == Recommendation.topic_id).outerjoin(Domain, Domain.domain_id == Topic.domain_id)
         .outerjoin(Subject, Subject.subject_id == Domain.subject_id).where(Intervention.school_id == ctx.school_id))
    if class_id is not None:
        require_class(session, ctx, class_id)
        q = q.join(Enrolment, Enrolment.student_id == Student.student_id).where(Enrolment.class_id == class_id)
    mine = scoped_ids(session, ctx, class_id, section) if class_id is not None else allowed_student_ids(session, ctx)      # a teacher: only their own students'
    if mine is not None:
        q = q.where(Intervention.student_id.in_(mine)) if mine else q.where(Intervention.student_id == -1)
    if status:
        q = q.where(Intervention.status == status)
    return [_row(session, *r) for r in session.execute(q.order_by(Intervention.intervention_id))]


@router.post("", status_code=201)
def assign(body: AssignIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Assign the practice a recommendation proposes. Refused when the student already has the maximum active topics."""
    rec = session.get(Recommendation, body.rec_id)
    if rec is not None and rec.school_id == ctx.school_id:
        require_student(session, ctx, rec.student_id)
    try:
        i = svc.assign(session, ctx.school_id, body.rec_id, ctx.user, body.start_date, body.due_date)
    except svc.InterventionError as e:
        raise HTTPException(409, str(e))
    return dict(id=i.intervention_id, status=i.status, start_date=i.start_date.isoformat(), due_date=i.due_date.isoformat())


@router.patch("/{intervention_id}")
def patch(intervention_id: int, body: PatchIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """start -> complete (creates the reassessment) -> result (enters its marks and recomputes the prediction)."""
    iv = session.get(Intervention, intervention_id)
    if iv is not None and iv.school_id == ctx.school_id:
        require_student(session, ctx, iv.student_id)
    try:
        if body.action == "start":
            i = svc.start(session, ctx.school_id, intervention_id)
            return dict(id=i.intervention_id, status=i.status)
        if body.action == "complete":
            i = svc.complete(session, ctx.school_id, intervention_id, today=body.on)
            return dict(id=i.intervention_id, status=i.status, reassessment_id=i.reassessment_id)
        if body.marks_obtained is None or body.max_marks is None:
            raise HTTPException(422, "marks_obtained and max_marks are required for a result")
        out = svc.record_result(session, ctx.school_id, intervention_id, body.marks_obtained, body.max_marks,
                                now=datetime.combine(body.on, datetime.min.time()).replace(hour=10) if body.on else None)
        pj = lambda p: None if p is None else dict(predicted=p.predicted, low=p.low, high=p.high, risk=p.risk, confidence=p.confidence)
        return dict(id=intervention_id, status="reassessed", subject_id=out["subject_id"], before=pj(out["before"]), after=pj(out["after"]))
    except svc.InterventionError as e:
        raise HTTPException(409, str(e))
