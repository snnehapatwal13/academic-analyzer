"""Thresholds, targets and settings history. Staff read; the school admin changes thresholds. Served under /api/v1 only.

Assessment types, recommendation rules and per-student targets already have endpoints (api/setup.py)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import Ctx, admin_only, get_session, staff_only
from app.scope import allowed_student_ids, require_class
from app.services import settings_admin as svc
from app.services.jobs import get_runner, recompute_job

router = APIRouter(prefix="/settings", tags=["settings"])


def _guard(fn):
    try:
        return fn()
    except svc.SettingsError as e:
        raise HTTPException(e.status, e.message)


@router.get("/thresholds")
def thresholds(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.current_values(session, ctx.school_id)


class ThresholdsIn(BaseModel):
    bands_strong: Optional[float] = None
    bands_average: Optional[float] = None
    bands_needs_improvement: Optional[float] = None
    priority_target: Optional[float] = None
    risk_low_min: Optional[float] = None
    risk_medium_min: Optional[float] = None
    risk_pass_mark: Optional[float] = None
    recommendation_max_active_topics: Optional[int] = None
    recommendation_cycle_days: Optional[int] = None
    recommendation_exit_pct: Optional[float] = None
    recommendation_coverage_trigger: Optional[float] = None


@router.put("/thresholds")
def save_thresholds(b: ThresholdsIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Change any of the thresholds. Saved as a new version listing each old -> new value; nothing is saved if nothing changed."""
    overrides: dict = {}
    for field, value in b.model_dump(exclude_none=True).items():
        section, _, key = field.partition("_")
        overrides.setdefault(section, {})[key] = value
    version, changes, saved = _guard(lambda: svc.apply_overrides(session, ctx.school_id, overrides, ctx.user))
    session.commit()
    sid = ctx.school_id
    job = get_runner().enqueue("recompute after settings v%d" % version, lambda: recompute_job(sid), sid) if saved else None
    return dict(version=version, saved=saved, changes=changes, job_id=job)


@router.get("/history")
def history(page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100), ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.history(session, ctx.school_id, page, page_size)


@router.get("/targets")
def targets(class_id: int, q: Optional[str] = None, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
            ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    require_class(session, ctx, class_id)
    return _guard(lambda: svc.targets(session, ctx.school_id, class_id, q, page, page_size, allowed_student_ids(session, ctx, class_id)))
