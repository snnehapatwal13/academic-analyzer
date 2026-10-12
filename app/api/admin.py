from __future__ import annotations

import os
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import load_config, update_config
from app.db import session_scope
from app.deps import Ctx, admin_only, get_ctx, get_session, staff_only
from app.models import AnalyticsConfig
from app.services.erp_sync import CsvErpSource, sync_school
from app.services.jobs import get_runner, recompute_job

router = APIRouter(tags=["admin"])


class RecomputeIn(BaseModel):
    student_ids: Optional[List[int]] = None
    reason: str = "marks published"


@router.post("/recompute", status_code=202)
def recompute(body: RecomputeIn = RecomputeIn(), ctx: Ctx = Depends(staff_only)):
    """Internal: the scheduler calls this when marks are published. Returns at once; poll /jobs/{id}."""
    sid, ids = ctx.school_id, body.student_ids
    jid = get_runner().enqueue("recompute: " + body.reason, lambda: recompute_job(sid, ids), sid)
    return dict(job_id=jid, status=get_runner().status(jid, sid)["status"])


@router.get("/jobs/{job_id}")
def job(job_id: int, ctx: Ctx = Depends(staff_only)):
    j = get_runner().status(job_id, ctx.school_id)
    if j is None:
        raise HTTPException(404, "Job not found")
    return j


@router.get("/jobs")
def jobs(ctx: Ctx = Depends(staff_only)):
    return get_runner().recent(ctx.school_id)


class SyncIn(BaseModel):
    exam_refs: Optional[List[str]] = Field(None, description="omit for a full sync; list the published exams for an incremental sync")


@router.post("/sync", status_code=202)
def sync(body: SyncIn = SyncIn(), ctx: Ctx = Depends(admin_only)):
    """Read-only pull from the ERP (CSV stand-in locally), then recompute only the students whose marks changed."""
    sid, refs = ctx.school_id, body.exam_refs
    erp_dir = Path(os.environ.get("ERP_DIR", "data/erp"))

    def work() -> dict:
        with session_scope() as session:
            res = sync_school(session, sid, CsvErpSource(erp_dir), refs)
            changed = sorted(res.changed_student_ids)
        out = dict(students_added=res.students_added, assessments_added=res.assessments_added, scores_added=res.scores_added,
                   scores_updated=res.scores_updated, errors=res.errors, recomputed=0)
        if changed or refs is None:
            out["recompute"] = recompute_job(sid, changed or None)
            out["recomputed"] = out["recompute"]["students"]
        return out

    jid = get_runner().enqueue("sync " + ("full" if refs is None else ",".join(refs)), work, sid)
    return dict(job_id=jid)


class ConfigIn(BaseModel):
    overrides: Dict = Field(description="partial settings, deep-merged onto the latest version, e.g. {'bands': {'strong': 75}}")
    recompute: bool = True


@router.get("/config")
def get_config(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    version, settings = load_config(session, ctx.school_id)
    history = [dict(version=c.version, saved=c.created_at.isoformat()) for c in session.scalars(
        select(AnalyticsConfig).where(AnalyticsConfig.school_id == ctx.school_id).order_by(AnalyticsConfig.version))]
    return dict(version=version, settings=settings.model_dump(), history=history)


@router.put("/config")
def put_config(body: ConfigIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Saves a NEW version (old versions are never edited) and recomputes, so every result names the rules that made it."""
    try:
        version, settings = update_config(session, ctx.school_id, body.overrides)
    except Exception as e:  # noqa: BLE001 - validation errors from the settings model
        raise HTTPException(422, str(e))
    if not (settings.bands.strong > settings.bands.average > settings.bands.needs_improvement):
        raise HTTPException(422, "Bands must go Strong > Average > Needs improvement")
    if not settings.risk.low_min > settings.risk.medium_min:
        raise HTTPException(422, "Low risk must start above Medium risk")
    if abs(settings.prediction.w_h + settings.prediction.w_r - 1) > 1e-9:
        raise HTTPException(422, "w_H and w_R must add up to 1")
    session.commit()
    jid = None
    if body.recompute:
        sid = ctx.school_id
        jid = get_runner().enqueue("recompute after config v%d" % version, lambda: recompute_job(sid), sid)
    return dict(version=version, job_id=jid)
