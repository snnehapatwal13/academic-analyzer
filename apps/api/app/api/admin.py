from __future__ import annotations

from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import load_config, update_config
from app.db import session_scope
from app.deps import Ctx, admin_only, get_ctx, get_session, staff_only
from app.scope import allowed_student_ids
from app.models import AnalyticsConfig, AuditLog, Class, Domain, Enrolment, PerformanceRecord, PredictionRecord, Subject, Topic
from app.services.erp_sources import ErpNotConfigured, describe_source, source_from_env
from app.services.erp_sync import sync_school
from app.services.jobs import get_runner, recompute_job

router = APIRouter(tags=["admin"])


class RecomputeIn(BaseModel):
    student_ids: Optional[List[int]] = None
    reason: str = "marks published"


@router.post("/recompute", status_code=202)
def recompute(body: RecomputeIn = RecomputeIn(), ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Internal: the scheduler calls this when marks are published. Returns at once; poll /jobs/{id}.
    A teacher may only name students from their own classes; recomputing the whole school is for admins."""
    mine = allowed_student_ids(session, ctx)
    if mine is not None:
        if not body.student_ids:
            raise HTTPException(403, "Name the students to recompute. Recomputing the whole school is for administrators.")
        if not set(body.student_ids) <= mine:
            raise HTTPException(403, "Some of those students are not in your classes.")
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


@router.get("/erp/status")
def erp_status(ctx: Ctx = Depends(admin_only)):
    """Which ERP source is configured (csv, mysql or none) and whether it looks usable. Reads no data."""
    return describe_source()


@router.post("/sync", status_code=202)
def sync(body: SyncIn = SyncIn(), ctx: Ctx = Depends(admin_only)):
    """Read-only pull from the configured ERP, then recompute only the students whose marks changed."""
    sid, refs = ctx.school_id, body.exam_refs
    try:
        source = source_from_env()                      # fail now, with a plain message, rather than inside the background job
    except ErpNotConfigured as e:
        raise HTTPException(409, str(e))

    def work() -> dict:
        with session_scope(school_id=sid) as session:
            res = sync_school(session, sid, source, refs)
            changed = sorted(res.changed_student_ids)
        out = dict(students_added=res.students_added, students_linked=res.students_linked, sections_added=res.sections_added,
                   assessments_added=res.assessments_added, scores_added=res.scores_added, scores_updated=res.scores_updated,
                   errors=res.errors, recomputed=0)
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
    from app.services.views import config_json
    return config_json(session, ctx.school_id)


@router.put("/config")
def put_config(body: ConfigIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Saves a NEW version (old versions are never edited) and recomputes, so every result names the rules that made it.
    The version note lists each old -> new value; nothing is saved when nothing changed."""
    from app.services import settings_admin
    try:
        version, _, saved = settings_admin.apply_overrides(session, ctx.school_id, body.overrides, ctx.user)
    except settings_admin.SettingsError as e:
        raise HTTPException(e.status, e.message)
    session.commit()
    jid = None
    if body.recompute and saved:
        sid = ctx.school_id
        jid = get_runner().enqueue("recompute after config v%d" % version, lambda: recompute_job(sid), sid)
    return dict(version=version, job_id=jid)


# ----------------------------------------------------------------- M8.3 audit log
@router.get("/audit-log")
def audit_log(action: Optional[str] = None, actor: Optional[str] = None,
              page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
              ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    stmt = select(AuditLog).where(AuditLog.school_id == ctx.school_id)
    if action:
        stmt = stmt.where(AuditLog.action.ilike(f"%{action}%"))
    if actor:
        stmt = stmt.where(AuditLog.actor.ilike(f"%{actor}%"))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.scalars(stmt.order_by(AuditLog.at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return dict(total=total, items=[
        dict(audit_id=r.audit_id, at=r.at.isoformat(), actor=r.actor, action=r.action, status=r.status)
        for r in rows
    ])


# ----------------------------------------------------------------- M8.4 school analytics
@router.get("/school-analytics")
def school_analytics(ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Risk distribution by class (from latest overall PredictionRecord per student), weakest topics school-wide."""
    sid = ctx.school_id

    # latest overall prediction_id per student in this school
    latest_sub = (
        select(func.max(PredictionRecord.pred_id).label("pred_id"), PredictionRecord.student_id)
        .where(PredictionRecord.school_id == sid, PredictionRecord.subject_id.is_(None),
               PredictionRecord.scenario == "official")
        .group_by(PredictionRecord.student_id)
        .subquery()
    )
    latest_risk = dict(
        session.execute(
            select(PredictionRecord.student_id, PredictionRecord.risk)
            .join(latest_sub, PredictionRecord.pred_id == latest_sub.c.pred_id)
        ).all()
    )

    classes_q = session.execute(
        select(Class.class_id, Class.grade, Class.academic_year)
        .where(Class.school_id == sid)
        .order_by(Class.grade, Class.academic_year)
    ).all()

    class_risk = []
    for cls in classes_q:
        enrolments = session.scalars(
            select(Enrolment.student_id).where(Enrolment.class_id == cls.class_id, Enrolment.school_id == sid)
        ).all()
        if not enrolments:
            continue
        counts: dict = {"High": 0, "Medium": 0, "Low": 0}
        for st_id in enrolments:
            r = latest_risk.get(st_id)
            if r in counts:
                counts[r] += 1
        class_risk.append(dict(class_id=cls.class_id, grade=cls.grade,
                               academic_year=cls.academic_year, **counts, total=sum(counts.values())))

    # weakest topics: average pct from PerformanceRecord at topic level, min 3 students assessed
    topic_rows = session.execute(
        select(PerformanceRecord.level_ref, Topic.name, Subject.name,
               func.avg(PerformanceRecord.pct), func.count())
        .join(Topic, Topic.topic_id == PerformanceRecord.level_ref)
        .join(Domain, Domain.domain_id == Topic.domain_id)
        .join(Subject, Subject.subject_id == Domain.subject_id)
        .where(PerformanceRecord.school_id == sid, PerformanceRecord.level == "topic")
        .group_by(PerformanceRecord.level_ref, Topic.name, Subject.name)
        .having(func.count() >= 3)
        .order_by(func.avg(PerformanceRecord.pct))
        .limit(15)
    ).all()

    weak_topics = [
        dict(topic_id=row[0], topic=row[1], subject=row[2], avg_pct=round(row[3], 1), n=row[4])
        for row in topic_rows
    ]

    return dict(class_risk=class_risk, weak_topics=weak_topics)
