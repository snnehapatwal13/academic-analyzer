from __future__ import annotations

from datetime import date
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import load_config
from app.deps import Ctx, get_ctx, get_session
from app.scope import require_student
from app.engines.evidence import load_evidence, subject_features, summarize_topics
from app.engines.performance import load_structure
from app.engines.prediction import predict_subject
from app.engines.reassessment import scenario_gain, what_if
from app.engines.risk import risk_band
from app.engines.trend import round_half_up
from app.models import Domain, Student, Subject, Topic
from app.services import views
from app.services.pipeline import compute_student

router = APIRouter(prefix="/students", tags=["students"])


def _student(session: Session, ctx: Ctx, student_id: int) -> Student:
    require_student(session, ctx, student_id)
    s = session.get(Student, student_id)
    if s is None or s.school_id != ctx.school_id:
        raise HTTPException(404, "Student not found")
    return s


@router.get("/{student_id}/performance")
def performance(student_id: int, level: Optional[str] = Query(None, pattern="^(topic|domain|subject|overall)$"),
                ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    _student(session, ctx, student_id)
    rows = views.performance_json(session, ctx.school_id, student_id, level)
    _, settings = load_config(session, ctx.school_id)
    return dict(student_id=student_id, level=level or "all", records=rows, as_of=rows[0]["as_of"] if rows else None,
                config_version=rows[0]["config_version"] if rows else None)


@router.get("/{student_id}/predictions")
def predictions(student_id: int, ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    _student(session, ctx, student_id)
    names = {s.subject_id: s.name for s in session.scalars(select(Subject).where(Subject.school_id == ctx.school_id))}
    preds = views.latest_predictions(session, ctx.school_id, student_id)
    rows = [views.prediction_json(p, names.get(sid)) for sid, p in preds.items()]
    return dict(student_id=student_id, predictions=rows, as_of=rows[0]["as_of"] if rows else None,
                config_version=rows[0]["config_version"] if rows else None,
                note="Estimates, not promises: every prediction is a range with a confidence level and the factors behind it.")


@router.get("/{student_id}/replay")
def replay(student_id: int, as_of: Optional[date] = Query(None, description="Use only assessments dated on or before this day"),
           config_version: Optional[int] = Query(None, description="Settings version to apply; default is the latest"),
           ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    """What the official prediction would have been with the evidence up to `as_of` and a given settings version.

    Read-only: nothing is stored, so it never changes the official history. Stored results are append-only, so the
    same question can also be answered from the saved rows (see /predictions).
    """
    _student(session, ctx, student_id)
    try:
        version, settings = load_config(session, ctx.school_id, config_version)
    except KeyError:
        raise HTTPException(404, "That settings version does not exist")
    res = compute_student(session, ctx.school_id, student_id, settings, as_of_date=as_of)
    ev = load_evidence(session, ctx.school_id, student_id, load_structure(session, ctx.school_id), as_of)
    names = {s.subject_id: s.name for s in session.scalars(select(Subject).where(Subject.school_id == ctx.school_id))}
    pred = lambda p: dict(predicted=p.P, low=p.low, high=p.high, confidence=p.confidence, risk=p.risk)
    return dict(student_id=student_id, as_of=as_of.isoformat() if as_of else None, config_version=version, stored=False,
                assessments_used=int(ev["assessment_id"].nunique()) if not ev.empty else 0,
                subjects=[dict(subject_id=sid, subject=names.get(sid), **pred(s.prediction)) for sid, s in res.subjects.items()],
                overall=pred(res.overall) if res.overall else None)


@router.get("/{student_id}/report")
def report(student_id: int, ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    """Everything the student report screen shows, with the assessments behind each number."""
    _student(session, ctx, student_id)
    return views.student_detail(session, ctx.school_id, student_id)


class WhatIfIn(BaseModel):
    subject_id: int
    targets: Dict[int, float] = Field(default_factory=dict, description="topic_id -> expected topic %, capped at 100")
    scenario: Optional[str] = Field(None, pattern="^(plus10|practice)$", description="plus10: weak topics +10; practice: recommended practice completed")


@router.post("/{student_id}/what-if")
def what_if_estimate(student_id: int, body: WhatIfIn, ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    """Scenario estimate for a set of topic changes. Never stored as the official prediction."""
    _student(session, ctx, student_id)
    version, settings = load_config(session, ctx.school_id)
    structure = load_structure(session, ctx.school_id)
    ev = load_evidence(session, ctx.school_id, student_id, structure)
    sub = session.get(Subject, body.subject_id)
    if sub is None or sub.school_id != ctx.school_id:
        raise HTTPException(404, "Subject not found")
    f = subject_features(ev, structure, body.subject_id, settings)
    if f is None:
        raise HTTPException(409, "No assessments in this subject yet")
    res = compute_student(session, ctx.school_id, student_id, settings, structure)
    base = res.subjects[body.subject_id].prediction
    topics = [t for t in summarize_topics(ev, settings).values() if t.subject_id == body.subject_id]
    topic_rows = list(session.execute(select(Topic, Domain).join(Domain, Domain.domain_id == Topic.domain_id)
                                      .where(Topic.school_id == ctx.school_id, Domain.subject_id == body.subject_id)))
    summ = {t.topic_id: t for t in topics}
    pcts = {t.topic_id: (summ[t.topic_id].pct if t.topic_id in summ else f.R) for t, _ in topic_rows}   # untested topics sit at R
    weights = {t.topic_id: t.exam_weight for t, _ in topic_rows}
    targets = dict(body.targets)
    if body.scenario:
        for tid, ts in summ.items():
            if res.topic_labels.get(tid) != "Weakness":
                continue
            gain = 10.0 if body.scenario == "plus10" else scenario_gain(ts.pct, settings)
            if gain:
                targets[tid] = ts.pct + gain
    unknown = [t for t in targets if t not in pcts]
    if unknown:
        raise HTTPException(422, "Topics not in this subject: %s" % unknown)
    P = round_half_up(what_if(base.P, pcts, weights, targets, settings.what_if.rho), 1)
    h = base.h
    return dict(student_id=student_id, subject_id=body.subject_id, stored=False, current=dict(P=base.P, low=base.low, high=base.high),
                estimate=dict(P=P, low=max(0, int(round_half_up(P - h))), high=min(100, int(round_half_up(P + h))), risk=risk_band(P, settings.risk)),
                rho=settings.what_if.rho, weighted_sum=round(sum((min(100.0, v) - pcts[k]) * weights[k] for k, v in targets.items()), 3), targets={str(k): round(min(100.0, v), 1) for k, v in targets.items()}, config_version=version,
                note="An estimate. Never stored as the official prediction; each topic is capped at 100%.")
