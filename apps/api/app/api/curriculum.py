"""Subjects, domains, topics and exam weights of a class. Staff read; the school admin changes. Served under /api/v1 only.

Adding or deleting a domain or topic uses the existing /domains and /topics endpoints (api/setup.py)."""
from __future__ import annotations

from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import Ctx, admin_only, get_session, staff_only
from app.scope import require_class
from app.services import curriculum as svc
from app.services.jobs import get_runner, recompute_job
from app.services.setup import SetupError

router = APIRouter(prefix="/curriculum", tags=["curriculum"])


def _guard(fn):
    try:
        return fn()
    except svc.CurriculumError as e:
        raise HTTPException(e.status, str(e))
    except SetupError as e:
        raise HTTPException(409, str(e))


def _recompute(ctx: Ctx, reason: str) -> int:
    sid = ctx.school_id
    return get_runner().enqueue("recompute: " + reason, recompute_job, sid, sid)


@router.get("/classes/{class_id}")
def class_tree(class_id: int, include_archived: bool = False, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Every subject of the class with its domains, topics and a weights status (weights_ok / problem)."""
    require_class(session, ctx, class_id)
    return _guard(lambda: svc.tree(session, ctx.school_id, class_id, include_archived))


class SubjectIn(BaseModel):
    name: str = Field(max_length=100)
    final_max_marks: float = Field(100, gt=0, le=1000)


class SubjectPatch(BaseModel):
    name: Optional[str] = Field(None, max_length=100)
    final_max_marks: Optional[float] = Field(None, gt=0, le=1000)


@router.post("/classes/{class_id}/subjects", status_code=201)
def add_subject(class_id: int, b: SubjectIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    s = _guard(lambda: svc.add_subject(session, ctx.school_id, class_id, b.name, b.final_max_marks))
    return dict(id=s.subject_id, name=s.name, final_max_marks=s.final_max_marks)


@router.get("/common-subjects")
def common_subjects(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return [x["name"] for x in svc.subject_list(session, ctx.school_id)]


class NewSubjectIn(BaseModel):
    name: str = Field(max_length=100)


@router.get("/subject-list")
def subject_list(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.subject_list(session, ctx.school_id)


@router.post("/subject-list", status_code=201)
def add_to_list(b: NewSubjectIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    r = _guard(lambda: svc.add_school_subject(session, ctx.school_id, b.name))
    return dict(id=r.school_subject_id, name=r.name, custom=True)


@router.delete("/subject-list/{subject_id}", status_code=204)
def remove_from_list(subject_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_school_subject(session, ctx.school_id, subject_id))


class CommonIn(BaseModel):
    names: Optional[List[str]] = None


@router.post("/classes/{class_id}/subjects/common", status_code=201)
def add_common(class_id: int, b: CommonIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    return _guard(lambda: svc.add_common_subjects(session, ctx.school_id, class_id, b.names))


@router.patch("/subjects/{subject_id}")
def edit_subject(subject_id: int, b: SubjectPatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    s = _guard(lambda: svc.update_subject(session, ctx.school_id, subject_id, b.name, b.final_max_marks))
    return dict(id=s.subject_id, name=s.name, final_max_marks=s.final_max_marks)


@router.delete("/subjects/{subject_id}")
def remove_subject(subject_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_subject(session, ctx.school_id, subject_id))
    return dict(deleted=subject_id)


class WeightsIn(BaseModel):
    weights: Dict[int, float] = Field(description="topic_id -> share of the final paper (0 to 1), for every active topic of the subject; must total 1")


@router.put("/subjects/{subject_id}/weights")
def save_weights(subject_id: int, b: WeightsIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Saves all topic weights of a subject together. Refused unless they total exactly 100%."""
    out = _guard(lambda: svc.save_subject_weights(session, ctx.school_id, subject_id, b.weights, ctx.user))
    session.commit()
    out["job_id"] = _recompute(ctx, "exam weights") if out["changed"] else None
    return out


class NameIn(BaseModel):
    name: str = Field(max_length=100)


@router.patch("/domains/{domain_id}")
def rename_domain(domain_id: int, b: NameIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    d = _guard(lambda: svc.rename_domain(session, ctx.school_id, domain_id, b.name))
    return dict(id=d.domain_id, name=d.name)


class TopicPatch(BaseModel):
    name: Optional[str] = Field(None, max_length=100)
    is_active: Optional[bool] = Field(None, description="false archives the topic (allowed even when it has marks); true restores it")


@router.patch("/topics/{topic_id}")
def edit_topic(topic_id: int, b: TopicPatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    def work():
        t = None
        if b.name is not None:
            t = svc.rename_topic(session, ctx.school_id, topic_id, b.name)
        if b.is_active is not None:
            t = svc.set_topic_active(session, ctx.school_id, topic_id, b.is_active, ctx.user)
        return t or svc._find(session, svc.Topic, ctx.school_id, topic_id, "Topic")
    t = _guard(work)
    session.commit()
    job = _recompute(ctx, "topic change") if b.is_active is not None else None
    return dict(id=t.topic_id, name=t.name, is_active=t.is_active, job_id=job)
