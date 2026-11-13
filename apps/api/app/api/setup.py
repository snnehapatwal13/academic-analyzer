"""Setup pages: structure, assessments, assessment types, recommendation rules, student targets, student requests, bundles."""
from __future__ import annotations

from datetime import date as Date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import RuleConfig, load_config
from app.deps import Ctx, admin_only, get_ctx, get_session, staff_only
from app.scope import allowed_student_ids, require_class, require_student
from app.models import Class, Enrolment, Student
from app.services import requests_svc, setup as svc, views
from app.services.interventions import InterventionError
from app.services.jobs import get_runner, recompute_job

router = APIRouter(tags=["setup"])


def _guard(fn):
    try:
        return fn()
    except (svc.SetupError, InterventionError) as e:
        raise HTTPException(409, str(e))


def _recompute(ctx: Ctx, reason: str) -> int:
    sid = ctx.school_id
    return get_runner().enqueue("recompute: " + reason, recompute_job, sid, sid)


# ---------------------------------------------------------------- structure
class DomainIn(BaseModel):
    subject_id: int
    name: str = Field(min_length=1, max_length=100)


class TopicIn(BaseModel):
    domain_id: int
    name: str = Field(min_length=1, max_length=100)
    exam_weight: float = Field(ge=0, le=1)


class WeightIn(BaseModel):
    exam_weight: float = Field(ge=0, le=1)


@router.get("/structure")
def structure(class_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    require_class(session, ctx, class_id)
    return views.structure_json(session, ctx.school_id, class_id)


@router.post("/domains", status_code=201)
def add_domain(b: DomainIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    d = _guard(lambda: svc.add_domain(session, ctx.school_id, b.subject_id, b.name))
    return dict(id=d.domain_id, name=d.name)


@router.delete("/domains/{domain_id}")
def delete_domain(domain_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_domain(session, ctx.school_id, domain_id))
    return dict(deleted=domain_id)


@router.post("/topics", status_code=201)
def add_topic(b: TopicIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    t = _guard(lambda: svc.add_topic(session, ctx.school_id, b.domain_id, b.name, b.exam_weight))
    return dict(id=t.topic_id, name=t.name, exam_weight=t.exam_weight)


@router.put("/topics/{topic_id}")
def update_topic(topic_id: int, b: WeightIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    t = _guard(lambda: svc.update_topic_weight(session, ctx.school_id, topic_id, b.exam_weight, ctx.user))
    session.commit()
    return dict(id=t.topic_id, exam_weight=t.exam_weight, job_id=_recompute(ctx, "exam weight of %s" % t.name))


@router.delete("/topics/{topic_id}")
def delete_topic(topic_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_topic(session, ctx.school_id, topic_id))
    return dict(deleted=topic_id)


# -------------------------------------------------------- assessment types
class TypeIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    weight: float = Field(gt=0, le=10)


class TypePatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    weight: Optional[float] = Field(None, gt=0, le=10)


@router.get("/assessment-types")
def types(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return views.types_json(session, ctx.school_id)


@router.post("/assessment-types", status_code=201)
def add_type(b: TypeIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    t = _guard(lambda: svc.add_type(session, ctx.school_id, b.name, b.weight, ctx.user))
    return dict(id=t.type_id, name=t.name, weight=t.weight, config_version=load_config(session, ctx.school_id)[0])


@router.put("/assessment-types/{type_id}")
def update_type(type_id: int, b: TypePatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    t = _guard(lambda: svc.update_type(session, ctx.school_id, type_id, b.name, b.weight, ctx.user))
    session.commit()
    return dict(id=t.type_id, name=t.name, weight=t.weight, config_version=load_config(session, ctx.school_id)[0], job_id=_recompute(ctx, "type weight"))


@router.delete("/assessment-types/{type_id}")
def delete_type(type_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_type(session, ctx.school_id, type_id, ctx.user))
    return dict(deleted=type_id)


# -------------------------------------------------------------- assessments
class TopicMarks(BaseModel):
    topic_id: int
    marks: float


class AssessmentIn(BaseModel):
    subject_id: int
    type_id: int
    title: str = Field(min_length=1, max_length=200)
    date: Date
    max_marks: float = Field(gt=0)
    topics: List[TopicMarks]


class AssessmentPatch(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    date: Optional[Date] = None
    type_id: Optional[int] = None


@router.get("/assessments")
def assessments(class_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    require_class(session, ctx, class_id)
    return views.assessments_json(session, ctx.school_id, class_id)


@router.post("/assessments", status_code=201)
def create_assessment(b: AssessmentIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Schedule an assessment. It counts toward coverage once its marks arrive from the ERP."""
    a = _guard(lambda: svc.create_planned(session, ctx.school_id, b.subject_id, b.type_id, b.title, b.date, b.max_marks, [(t.topic_id, t.marks) for t in b.topics]))
    return dict(id=a.assessment_id, title=a.title, date=a.date.isoformat(), plan=a.plan)


@router.put("/assessments/{assessment_id}")
def update_assessment(assessment_id: int, b: AssessmentPatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    a = _guard(lambda: svc.update_planned(session, ctx.school_id, assessment_id, b.title, b.date, b.type_id))
    return dict(id=a.assessment_id, title=a.title, date=a.date.isoformat(), type_id=a.type_id)


@router.delete("/assessments/{assessment_id}")
def delete_assessment(assessment_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_planned(session, ctx.school_id, assessment_id))
    return dict(deleted=assessment_id)


# -------------------------------------------------------------------- rules
class RuleIn(BaseModel):
    condition: str = Field(min_length=1, max_length=200)
    action: str = Field(min_length=1, max_length=300)
    load: str = Field(min_length=1, max_length=100)


class RulePatch(BaseModel):
    condition: Optional[str] = Field(None, min_length=1, max_length=200)
    action: Optional[str] = Field(None, min_length=1, max_length=300)
    load: Optional[str] = Field(None, min_length=1, max_length=100)
    on: Optional[bool] = None


@router.get("/recommendation-rules")
def rules(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return [r.model_dump() for r in load_config(session, ctx.school_id)[1].rules]


@router.post("/recommendation-rules", status_code=201)
def add_rule(b: RuleIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """A custom rule is a note for teachers; the engine never applies it on its own."""
    cur = load_config(session, ctx.school_id)[1].rules
    n = 1 + max([int(r.id[1:]) for r in cur if r.custom and r.id[1:].isdigit()] + [0])
    rule = RuleConfig(id="c%d" % n, condition=b.condition, action=b.action, load=b.load, on=True, custom=True)
    v = svc.save_rules(session, ctx.school_id, cur + [rule], "Added rule %s" % b.condition, ctx.user)
    return dict(id=rule.id, config_version=v)


@router.put("/recommendation-rules/{rule_id}")
def update_rule(rule_id: str, b: RulePatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    cur = load_config(session, ctx.school_id)[1].rules
    rule = next((r for r in cur if r.id == rule_id), None)
    if rule is None:
        raise HTTPException(404, "Rule not found")
    notes = []
    if b.condition is not None and rule.custom:
        rule.condition = b.condition
    if b.action is not None and b.action != rule.action:
        rule.action = b.action; notes.append("action")
    if b.load is not None and b.load != rule.load:
        rule.load = b.load; notes.append("load")
    if b.on is not None and b.on != rule.on:
        rule.on = b.on; notes.append("switched " + ("on" if b.on else "off"))
    v = svc.save_rules(session, ctx.school_id, cur, "Rule %s: %s" % (rule.condition, ", ".join(notes) or "edited"), ctx.user)
    session.commit()
    return dict(id=rule_id, config_version=v, job_id=_recompute(ctx, "rule change"))


@router.delete("/recommendation-rules/{rule_id}")
def delete_rule(rule_id: str, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    cur = load_config(session, ctx.school_id)[1].rules
    rule = next((r for r in cur if r.id == rule_id), None)
    if rule is None:
        raise HTTPException(404, "Rule not found")
    if not rule.custom:
        raise HTTPException(409, "Built-in rules cannot be deleted. Switch it off instead.")
    v = svc.save_rules(session, ctx.school_id, [r for r in cur if r.id != rule_id], "Deleted rule %s" % rule.condition, ctx.user)
    return dict(deleted=rule_id, config_version=v)


# --------------------------------------------------------- targets, requests
class TargetIn(BaseModel):
    target: Optional[float] = Field(None, ge=0, le=100)


@router.put("/students/{student_id}/target")
def student_target(student_id: int, b: TargetIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """A school-set target replaces the pass-mark rule for that student. Saved as a new config version."""
    require_student(session, ctx, student_id)
    v = _guard(lambda: svc.set_student_target(session, ctx.school_id, student_id, b.target, ctx.user))
    session.commit()
    return dict(student_id=student_id, target=b.target, config_version=v, job_id=_recompute(ctx, "student target"))


class RequestIn(BaseModel):
    topic_id: int
    kind: str
    message: Optional[str] = Field(None, max_length=1000)


class DecisionIn(BaseModel):
    action: str = Field(pattern="^(approve|decline)$")
    reason: Optional[str] = Field(None, max_length=500)


@router.post("/student-requests", status_code=201)
def create_request(b: RequestIn, ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    if ctx.is_staff or ctx.student_id is None:
        raise HTTPException(403, "Students and parents send requests")
    r = _guard(lambda: requests_svc.create_request(session, ctx.school_id, ctx.student_id, b.topic_id, b.kind, b.message))
    # notify the student's class teachers + admins
    from app.services import notifications as notif_svc
    from app.models import Enrolment
    from sqlalchemy import select as _sel
    enrolment = session.scalars(
        _sel(Enrolment).where(Enrolment.student_id == ctx.student_id, Enrolment.school_id == ctx.school_id, Enrolment.status == "active")
    ).first()
    student_name = ctx.user or f"Student {ctx.student_id}"
    msg = f"{student_name} sent a new {b.kind} request."
    if b.message:
        msg += ' “' + b.message[:120] + '”'
    if enrolment:
        notif_svc.notify_staff_for_class(session, ctx.school_id, enrolment.class_id,
                                         "request", f"New request from {student_name}", msg,
                                         "student_request", r.request_id)
    else:
        notif_svc.notify_admins(session, ctx.school_id, "request",
                                f"New request from {student_name}", msg,
                                "student_request", r.request_id)
    return dict(id=r.request_id, status=r.status)


@router.get("/student-requests")
def list_requests(ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    if ctx.is_staff:
        return views.requests_json(session, ctx.school_id, student_ids=allowed_student_ids(session, ctx))      # a teacher: their students only
    if ctx.student_id is not None:
        return views.requests_json(session, ctx.school_id, ctx.student_id)
    return views.requests_json(session, ctx.school_id, student_ids=ctx.child_ids)                               # a parent with no child chosen: all her children, nobody else's


@router.patch("/student-requests/{request_id}")
def decide_request(request_id: int, b: DecisionIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    from app.models import StudentRequest
    req = session.get(StudentRequest, request_id)
    if req is not None and req.school_id == ctx.school_id:
        require_student(session, ctx, req.student_id)
    r = _guard(lambda: requests_svc.decide(session, ctx.school_id, request_id, b.action == "approve", ctx.user, b.reason))
    return dict(id=r.request_id, status=r.status)


# ------------------------------------------------------------------ bundles
@router.get("/classes/{class_id}/bundle")
def class_bundle(class_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Everything the teacher/admin screens need in one call: config, structure, assessments, every student's report, interventions, requests."""
    c = session.get(Class, class_id)
    if c is None or c.school_id != ctx.school_id:
        raise HTTPException(404, "Class not found")
    require_class(session, ctx, class_id)
    return views.class_bundle(session, ctx.school_id, class_id, allowed_student_ids(session, ctx, class_id))


@router.get("/students/{student_id}/bundle")
def student_bundle(student_id: int, ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    require_student(session, ctx, student_id)
    s = session.get(Student, student_id)
    if s is None or s.school_id != ctx.school_id:
        raise HTTPException(404, "Student not found")
    if session.scalar(select(Enrolment.enrolment_id).where(Enrolment.school_id == ctx.school_id, Enrolment.student_id == student_id)) is None:
        raise HTTPException(404, "This student is not enrolled in any class")
    return views.student_bundle(session, ctx.school_id, student_id)
