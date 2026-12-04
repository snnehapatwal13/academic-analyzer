from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import Ctx, get_session, staff_only
from app.scope import allowed_student_ids, class_ids, require_class
from app.services.dashboard import scoped_ids
from app.models import Assessment, Class, Intervention, Recommendation, Subject, Topic
from app.services import views

router = APIRouter(prefix="/classes", tags=["classes"])


def _class(session: Session, ctx: Ctx, class_id: int) -> Class:
    c = session.get(Class, class_id)
    if c is None or c.school_id != ctx.school_id:
        raise HTTPException(404, "Class not found")
    require_class(session, ctx, class_id)
    return c


@router.get("")
def list_classes(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    mine = class_ids(session, ctx)                      # a teacher sees only the classes they are assigned to
    return [dict(class_id=c.class_id, grade=c.grade, academic_year=c.academic_year)
            for c in session.scalars(select(Class).where(Class.school_id == ctx.school_id).order_by(Class.grade)) if mine is None or c.class_id in mine]


@router.get("/{class_id}/summary")
def summary(class_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    _class(session, ctx, class_id)
    return views.class_summary(session, ctx.school_id, class_id, allowed_student_ids(session, ctx, class_id))


@router.get("/{class_id}/risk-queue")
def risk_queue(class_id: int, subject_id: Optional[int] = Query(None, description="omit for the overall prediction"),
               section: Optional[str] = Query(None, description="only this section"), ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Students sorted High risk first, then by the gap between their predicted score and the target."""
    _class(session, ctx, class_id)
    return dict(class_id=class_id, subject_id=subject_id, section=section or None,
                queue=views.risk_queue(session, ctx.school_id, class_id, subject_id, scoped_ids(session, ctx, class_id, section)))


@router.get("/{class_id}/topic-heatmap")
def topic_heatmap(class_id: int, subject_id: int, section: Optional[str] = Query(None, description="only this section"),
                  assessment_id: Optional[int] = Query(None, description="show the result of this one test instead of every test so far"),
                  ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    _class(session, ctx, class_id)
    sub = session.get(Subject, subject_id)
    if sub is None or sub.school_id != ctx.school_id:
        raise HTTPException(404, "Subject not found")
    if assessment_id is not None:
        a = session.get(Assessment, assessment_id)
        if a is None or a.school_id != ctx.school_id or a.class_id != class_id or a.subject_id != subject_id:
            raise HTTPException(404, "Assessment not found")
    return views.topic_heatmap(session, ctx.school_id, class_id, subject_id, scoped_ids(session, ctx, class_id, section), assessment_id)


@router.get("/{class_id}/students")
def students(class_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    _class(session, ctx, class_id)
    out = []
    for s in views.class_students(session, ctx.school_id, class_id, allowed_student_ids(session, ctx, class_id)):
        o = views.latest_predictions(session, ctx.school_id, s.student_id).get(None)
        out.append(dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no,
                        predicted=None if o is None else o.predicted, low=None if o is None else o.low, high=None if o is None else o.high,
                        risk=None if o is None else o.risk))
    return out
