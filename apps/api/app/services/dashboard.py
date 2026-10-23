"""The teacher's class dashboard: everything on one screen in one call, limited to the students the caller may see.

Cards, risk by subject, who needs attention, the schedule, recent activity, the class trend and the weakest topics. Every figure comes from
stored results (predictions and performance records); nothing is recomputed here.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime
from typing import Dict, List, Optional, Set

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config import load_config
from app.deps import Ctx
from app.models import (Assessment, AuditLog, Class, Domain, Enrolment, Intervention, PerformanceRecord, PredictionRecord, Recommendation, Subject, Topic, User)
from app.scope import allowed_student_ids, overlaps
from app.services import views

RISK_KEYS = ("High", "Medium", "Low")


def scoped_ids(session: Session, ctx: Ctx, class_id: int, section: Optional[str]) -> Optional[Set[int]]:
    """The students this caller may see in this class, narrowed to one section if asked. None = everyone in the class."""
    ids = allowed_student_ids(session, ctx, class_id)
    if section:
        in_section = set(session.scalars(select(Enrolment.student_id).where(
            Enrolment.school_id == ctx.school_id, Enrolment.class_id == class_id, Enrolment.status == "active",
            func.lower(func.coalesce(Enrolment.section, "")) == section.lower())))
        ids = in_section if ids is None else ids & in_section
    return ids


def _topic_pcts(session: Session, school_id: int, student_id: int) -> Dict[int, float]:
    ts = views.latest_as_of(session, PerformanceRecord, school_id, student_id)
    if ts is None:
        return {}
    return {r.level_ref: r.pct for r in session.scalars(select(PerformanceRecord).where(
        PerformanceRecord.school_id == school_id, PerformanceRecord.student_id == student_id, PerformanceRecord.level == "topic", PerformanceRecord.as_of == ts))}


def _schedule(session: Session, ctx: Ctx, class_id: int, ids: Set[int], names: Dict[int, str], today: date) -> List[dict]:
    items: List[dict] = []
    for a, sub in session.execute(select(Assessment, Subject).join(Subject, Subject.subject_id == Assessment.subject_id).where(
            Assessment.school_id == ctx.school_id, Assessment.class_id == class_id, Assessment.status == "draft", Assessment.for_student_id.is_(None))):
        if not overlaps(session, ctx, a.class_id, a.subject_id, a.sections):
            continue
        items.append(dict(kind="assessment" if a.date >= today else "marks_due", date=a.date.isoformat(), title=a.title,
                          detail="%s%s" % (sub.name, " · section %s" % ", ".join(a.sections) if a.sections else ""), assessment_id=a.assessment_id))
    if ids:
        for iv, rec in session.execute(select(Intervention, Recommendation).join(Recommendation, Recommendation.rec_id == Intervention.rec_id).where(
                Intervention.school_id == ctx.school_id, Intervention.student_id.in_(ids), Intervention.status.in_(("assigned", "in_progress", "completed")))):
            topic = session.get(Topic, rec.topic_id) if rec.topic_id else None
            who = "%s · %s" % (names.get(iv.student_id, "?"), topic.name if topic else "practice")
            if iv.status == "completed":
                d = (iv.completed_at.date() if iv.completed_at else today).isoformat()
                items.append(dict(kind="reassessment", date=d, title="Enter reassessment marks", detail=who, assessment_id=iv.reassessment_id))
            elif iv.due_date:
                items.append(dict(kind="practice_due", date=iv.due_date.isoformat(), title="Practice due", detail=who, assessment_id=None))
    return sorted(items, key=lambda i: (i["date"], i["title"]))[:10]


def _phrase(row: AuditLog) -> Optional[str]:
    a = row.action or ""
    if a == "assessment.published":
        d = row.detail or {}
        return "published “%s” (%s students)" % (d.get("title", "an assessment"), d.get("students", "?"))
    if a.startswith("POST") and a.endswith("/marks/assessments"):
        return "created an assessment"
    if "/marks/assessments/" in a and a.endswith("/import/commit"):
        return "imported marks from a CSV file"
    if a.startswith("POST") and a.endswith("/interventions"):
        return "assigned practice to a student"
    if a.startswith("PATCH") and "/interventions/" in a:
        return "updated a practice cycle"
    if a.startswith("PATCH") and "/student-requests/" in a:
        return "answered a student request"
    if a.startswith("POST") and a.endswith("/people/students/import/commit"):
        return "imported students"
    return None


def _activity(session: Session, ctx: Ctx) -> List[dict]:
    q = select(AuditLog).where(AuditLog.school_id == ctx.school_id, or_(AuditLog.status.is_(None), AuditLog.status < 400),
                               or_(AuditLog.action == "assessment.published", AuditLog.action.like("POST %/marks/assessments"), AuditLog.action.like("%/marks/assessments/%/import/commit"),
                                   AuditLog.action.like("POST %/interventions"), AuditLog.action.like("PATCH %/interventions/%"), AuditLog.action.like("PATCH %/student-requests/%"),
                                   AuditLog.action.like("POST %/people/students/import/commit")))
    if ctx.role == "teacher" and ctx.user_id is not None:                 # a teacher sees their own actions; an admin sees the school's
        q = q.where(AuditLog.user_id == ctx.user_id)
    out, users = [], {}
    for row in session.scalars(q.order_by(AuditLog.audit_id.desc()).limit(60)):
        text = _phrase(row)
        if text is None:
            continue
        if row.user_id not in users:
            u = session.get(User, row.user_id) if row.user_id else None
            users[row.user_id] = u.name if u else (row.actor or "Someone")
        out.append(dict(at=row.at.isoformat(), who=users[row.user_id], what=text))
        if len(out) == 10:
            break
    return out


def _trend(session: Session, school_id: int, ids: Set[int]) -> List[dict]:
    """Class predicted average over time: on each recompute day every student counts with their latest prediction up to that day."""
    if not ids:
        return []
    rows = session.execute(select(PredictionRecord.student_id, PredictionRecord.as_of, PredictionRecord.predicted).where(
        PredictionRecord.school_id == school_id, PredictionRecord.student_id.in_(ids), PredictionRecord.subject_id.is_(None),
        PredictionRecord.scenario == "official").order_by(PredictionRecord.as_of)).all()
    days = sorted({r.as_of.date() for r in rows})
    latest: Dict[int, float] = {}
    by_day = defaultdict(list)
    for r in rows:
        by_day[r.as_of.date()].append(r)
    points = []
    for d in days:
        for r in by_day[d]:
            latest[r.student_id] = r.predicted
        points.append(dict(date=d.isoformat(), predicted_average=round(sum(latest.values()) / len(latest), 1), students=len(latest)))
    return points[-12:]


def dashboard(session: Session, ctx: Ctx, class_id: int, section: Optional[str]) -> dict:
    cls = session.get(Class, class_id)
    ids = scoped_ids(session, ctx, class_id, section)
    students = views.class_students(session, ctx.school_id, class_id, ids)
    sid_set = {s.student_id for s in students}
    names = {s.student_id: s.name for s in students}
    _, settings = load_config(session, ctx.school_id)
    subjects = list(session.scalars(select(Subject).where(Subject.school_id == ctx.school_id, Subject.class_id == class_id).order_by(Subject.subject_id)))

    by_subject = {s.subject_id: Counter() for s in subjects}
    topic_pcts: Dict[int, List[float]] = defaultdict(list)
    for stu in students:                                                   # one pass over the class
        preds = views.latest_predictions(session, ctx.school_id, stu.student_id)
        for sub in subjects:
            p = preds.get(sub.subject_id)
            by_subject[sub.subject_id][p.risk if p else "none"] += 1
        for tid, pct in _topic_pcts(session, ctx.school_id, stu.student_id).items():
            topic_pcts[tid].append(pct)

    queue = [r for r in views.risk_queue(session, ctx.school_id, class_id, None, sid_set) if r["risk"] != "Low"][:5]
    meta = {t.topic_id: (t.name, s.name) for t, d, s in session.execute(select(Topic, Domain, Subject).join(Domain, Domain.domain_id == Topic.domain_id)
                                                                         .join(Subject, Subject.subject_id == Domain.subject_id).where(Topic.school_id == ctx.school_id, Subject.class_id == class_id))}
    weakest = sorted(((tid, sum(v) / len(v), v) for tid, v in topic_pcts.items() if tid in meta), key=lambda x: x[1])[:5]
    return dict(
        **{"class": dict(id=cls.class_id, grade=cls.grade, academic_year=cls.academic_year)}, section=section or None,
        summary=views.class_summary(session, ctx.school_id, class_id, sid_set),
        risk_by_subject=[dict(subject_id=s.subject_id, subject=s.name, **{k.lower(): by_subject[s.subject_id][k] for k in RISK_KEYS}, no_data=by_subject[s.subject_id]["none"]) for s in subjects],
        needs_attention=[dict(student_id=r["student_id"], name=r["name"], predicted=r["predicted"], low=r["low"], high=r["high"], risk=r["risk"],
                              gap_to_target=r["gap_to_target"], top_priority=r["top_priority"]) for r in queue],
        schedule=_schedule(session, ctx, class_id, sid_set, names, date.today()),
        activity=_activity(session, ctx),
        trend=_trend(session, ctx.school_id, sid_set),
        weakest_topics=[dict(topic_id=tid, topic=meta[tid][0], subject=meta[tid][1], average=round(avg, 1), students=len(v),
                             below=sum(1 for x in v if x < settings.bands.needs_improvement)) for tid, avg, v in weakest],
    )
