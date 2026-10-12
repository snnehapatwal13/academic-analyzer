"""Read models for the dashboards. Lists read the latest stored result rows; the drill-down detail re-derives the same
numbers with the same engines so it always agrees with what the pipeline stores (and lists the assessments behind them)."""
from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Optional

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings, load_config
from app.engines.evidence import load_evidence
from app.engines.performance import load_structure
from app.engines.priority import classify_topic, priority_score
from app.engines.recommendation import rules_from_settings
from app.engines.risk import RISK_ORDER, risk_band
from app.engines.trend import round_half_up
from app.models import (Assessment, Class, Domain, Enrolment, Intervention, PerformanceRecord, PredictionRecord, Recommendation, Student, Subject, Topic)
from app.services.pipeline import compute_student


def iso(d) -> Optional[str]:
    return None if d is None else (d.isoformat() if hasattr(d, "isoformat") else str(d))


def latest_as_of(session: Session, model, school_id: int, student_id: int) -> Optional[datetime]:
    return session.scalar(select(func.max(model.as_of)).where(model.school_id == school_id, model.student_id == student_id))


def latest_predictions(session: Session, school_id: int, student_id: int) -> Dict[Optional[int], PredictionRecord]:
    ts = session.scalar(select(func.max(PredictionRecord.as_of)).where(PredictionRecord.school_id == school_id, PredictionRecord.student_id == student_id,
                                                                       PredictionRecord.scenario == "official"))
    if ts is None:
        return {}
    rows = session.scalars(select(PredictionRecord).where(PredictionRecord.school_id == school_id, PredictionRecord.student_id == student_id,
                                                          PredictionRecord.as_of == ts, PredictionRecord.scenario == "official")
                           .order_by(PredictionRecord.pred_id)).all()
    return {r.subject_id: r for r in rows}


def prediction_json(r: PredictionRecord, subject_name: Optional[str]) -> dict:
    f = r.factors or {}
    return dict(subject_id=r.subject_id, subject=subject_name or "Overall", predicted=r.predicted, low=r.low, high=r.high, confidence=r.confidence,
                risk=r.risk, factors=f.get("factors", []), confidence_reason=f.get("confidence_reason"), base_risk=f.get("base_risk"),
                escalation=f.get("escalation", []), features=f.get("features"), domain_risk=f.get("domain_risk"), model_version=r.model_version,
                as_of=iso(r.as_of), config_version=r.config_version)


def performance_json(session: Session, school_id: int, student_id: int, level: Optional[str]) -> List[dict]:
    ts = latest_as_of(session, PerformanceRecord, school_id, student_id)
    if ts is None:
        return []
    q = select(PerformanceRecord).where(PerformanceRecord.school_id == school_id, PerformanceRecord.student_id == student_id, PerformanceRecord.as_of == ts)
    if level:
        q = q.where(PerformanceRecord.level == level)
    names: Dict[tuple, str] = {}
    for t in session.scalars(select(Topic).where(Topic.school_id == school_id)):
        names[("topic", t.topic_id)] = t.name
    for d in session.scalars(select(Domain).where(Domain.school_id == school_id)):
        names[("domain", d.domain_id)] = d.name
    for s in session.scalars(select(Subject).where(Subject.school_id == school_id)):
        names[("subject", s.subject_id)] = s.name
    return [dict(level=r.level, ref=r.level_ref, name=names.get((r.level, r.level_ref), "Overall"), pct=round(r.pct, 2), band=r.band,
                 n_assessments=r.n_assessments, trend=r.trend, slope=None if r.slope is None else round(r.slope, 2),
                 residual_sd=None if r.residual_sd is None else round(r.residual_sd, 2), provisional=r.provisional,
                 assessments=r.inputs, as_of=iso(r.as_of), config_version=r.config_version)
            for r in session.scalars(q.order_by(PerformanceRecord.perf_id))]


def overall_trend(subs: List[dict]) -> str:
    imp = sum(1 for s in subs if s["trend"] == "Improving")
    dec = sum(1 for s in subs if s["trend"] == "Declining")
    return "Gradually improving" if imp > dec else "Declining" if dec > imp else "Stable"


def student_detail(session: Session, school_id: int, student_id: int) -> dict:
    version, settings = load_config(session, school_id)
    structure = load_structure(session, school_id)
    stu = session.get(Student, student_id)
    res = compute_student(session, school_id, student_id, settings, structure)
    ev = load_evidence(session, school_id, student_id, structure)
    names = {t.topic_id: t for t in session.scalars(select(Topic).where(Topic.school_id == school_id))}
    domains = {d.domain_id: d for d in session.scalars(select(Domain).where(Domain.school_id == school_id))}
    subjects = {s.subject_id: s for s in session.scalars(select(Subject).where(Subject.school_id == school_id))}
    enrol = session.scalar(select(Enrolment).where(Enrolment.school_id == school_id, Enrolment.student_id == student_id))
    target = settings.student_targets.get(str(student_id))

    def points(topic_id: int) -> List[dict]:
        g = ev[ev["topic_id"] == topic_id]
        out = []
        for aid, r in g.groupby("assessment_id", sort=False):
            out.append(dict(assessment_id=int(aid), title=r["title"].iloc[0], date=iso(r["date"].iloc[0].date()), type=r["type_name"].iloc[0],
                            weight=float(r["weight"].iloc[0]), pct=round(100.0 * r["marks"].sum() / r["max_marks"].sum(), 2), reassessment=bool(r["is_re"].iloc[0])))
        return out

    subs = []
    for sid, sr in res.subjects.items():
        f, p = sr.features, sr.prediction
        recent_ids = {x["assessment_id"] for x in f.recent}
        dom_json = []
        for dom in [d for d in domains.values() if d.subject_id == sid]:
            ds = res.domains.get(dom.domain_id)
            topics_json = []
            for t in [t for t in names.values() if t.domain_id == dom.domain_id]:
                ts = res.topics.get(t.topic_id)
                if ts is None:
                    topics_json.append(dict(id=t.topic_id, name=t.name, exam_weight=t.exam_weight, assessed=False))
                    continue
                label = res.topic_labels[t.topic_id]
                topics_json.append(dict(id=t.topic_id, name=t.name, exam_weight=t.exam_weight, assessed=True, pct=round(ts.pct, 2), band=ts.band, trend=ts.trend,
                                        slope=round(ts.slope, 2), residual_sd=round(ts.residual_sd, 2), n=ts.n, label=label, latest=round(ts.latest, 2),
                                        priority=round(priority_score(ts, settings), 2) if label == "Weakness" else None,
                                        pct_before_reassessment=round(ts.pct_regular, 2), reassessed_pct=None if ts.reassessed_pct is None else round(ts.reassessed_pct, 2),
                                        points=points(t.topic_id)))
            dom_json.append(dict(id=dom.domain_id, name=dom.name, assessed=ds is not None, pct=None if ds is None else round(ds.pct, 2),
                                 band=None if ds is None else ds.band, trend=None if ds is None else ds.trend,
                                 risk=sr.domain_risk.get(dom.domain_id) if ds else None, topics=topics_json))
        subs.append(dict(id=sid, name=subjects[sid].name, final_max_marks=structure.subject_final_max[sid], current=round(f.H_raw, 2), H=f.H, R=f.R,
                         slope=f.slope, residual_sd=round(f.residual_sd, 2), n=f.n, coverage=round(f.coverage, 1), trend=f.trend,
                         series=[round(v, 2) for v in f.series],
                         points=[dict(assessment_id=x["assessment_id"], title=x["title"], date=iso(x["date"].date()), weight=x["weight"],
                                      m=round(x["m"], 2), M=x["M"], pct=round(x["pct"], 2), in_recent=x["assessment_id"] in recent_ids) for x in f.points],
                         prediction=dict(P=p.P, base=p.base, shift=round(p.shift, 2), trend_adjustment=p.trend_adj, h=p.h, range_parts=[[n, round(v, 2)] for n, v in p.h_parts],
                                         low=p.low, high=p.high, confidence=p.confidence, confidence_reason=p.confidence_why, base_risk=p.base_risk, risk=p.risk,
                                         escalated=p.escalated, escalation=p.reasons, factors=p.factors),
                         domains=dom_json))
    o = res.overall
    overall = None if o is None else dict(current=round(o.current, 2), P=o.P, low=o.low, high=o.high, confidence=o.confidence, risk=o.risk, trend=overall_trend(subs))
    prios = [dict(topic_id=a.topic_id, topic=names[a.topic_id].name, subject_id=a.subject_id, subject=subjects[a.subject_id].name, pct=round(a.pct, 2),
                  exam_weight=a.exam_weight, trend=a.trend, score=round(a.score, 2), rank=a.rank) for a in res.priorities]
    rules = {r.id: r for r in rules_from_settings(settings)}
    recs = res.recommendations
    ivs = session.execute(select(Intervention, Recommendation).join(Recommendation, Recommendation.rec_id == Intervention.rec_id)
                          .where(Intervention.school_id == school_id, Intervention.student_id == student_id).order_by(Intervention.intervention_id)).all()
    return dict(
        student=dict(id=stu.student_id, name=stu.name, admission_no=stu.admission_no, section=enrol.section if enrol else None, target=target),
        as_of=iso(latest_as_of(session, PredictionRecord, school_id, student_id)), config_version=version, overall=overall, subjects=subs, priorities=prios,
        recommendations=dict(
            topics=[dict(topic_id=r.topic_id, topic=names[r.topic_id].name, subject_id=r.subject_id, subject=subjects[r.subject_id].name, pct=round(r.pct, 2),
                         priority_score=round(r.priority_score, 2), rank=r.rank, rule_id=r.rule.id, action=r.rule.action, load=r.rule.load) for r in recs.topics],
            extras=[dict(kind=e.kind, subject_id=e.subject_id, subject=subjects[e.subject_id].name, rule_id=e.rule.id, action=e.rule.action, load=e.rule.load, why=e.why,
                         topics=[names[t].name for t in e.topic_ids]) for e in recs.extras],
            blocked_by_limit=recs.blocked_by_limit),
        interventions=[dict(id=i.intervention_id, rec_id=i.rec_id, topic=names[r.topic_id].name if r.topic_id else None, subject_id=domains[names[r.topic_id].domain_id].subject_id if r.topic_id else None,
                            status=i.status, start=iso(i.start_date), due=iso(i.due_date), completed_at=iso(i.completed_at), reassessment_id=i.reassessment_id,
                            rule_id=r.action_type, action=rules[r.action_type].action if r.action_type in rules else None) for i, r in ivs])


def class_students(session: Session, school_id: int, class_id: int) -> List[Student]:
    return list(session.scalars(select(Student).join(Enrolment, Enrolment.student_id == Student.student_id)
                                .where(Student.school_id == school_id, Enrolment.class_id == class_id, Enrolment.status == "active").order_by(Student.student_id)))


def risk_queue(session: Session, school_id: int, class_id: int, subject_id: Optional[int] = None) -> List[dict]:
    _, settings = load_config(session, school_id)
    sub_names = {s.subject_id: s.name for s in session.scalars(select(Subject).where(Subject.school_id == school_id))}
    topic_names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == school_id))}
    out = []
    for stu in class_students(session, school_id, class_id):
        preds = latest_predictions(session, school_id, stu.student_id)
        pr = preds.get(subject_id)
        if pr is None:
            continue
        target = settings.student_targets.get(str(stu.student_id))
        gap = (target if target is not None else settings.priority.target) - pr.predicted
        top = session.scalars(select(Recommendation).where(Recommendation.school_id == school_id, Recommendation.student_id == stu.student_id,
                                                           Recommendation.priority_rank.is_not(None), Recommendation.status.in_(("open", "accepted", "done")))
                              .order_by(Recommendation.priority_score.desc())).all()
        f = pr.factors or {}
        out.append(dict(student_id=stu.student_id, name=stu.name, admission_no=stu.admission_no, predicted=pr.predicted, low=pr.low, high=pr.high,
                        confidence=pr.confidence, risk=pr.risk, trend=(f.get("features") or {}).get("trend"), gap_to_target=round(gap, 1), target=target,
                        escalation=f.get("escalation", []), top_priority=next((topic_names[r.topic_id] for r in top if subject_id is None or r.topic_id), None),
                        subject=sub_names.get(subject_id, "Overall")))
    return sorted(out, key=lambda r: (RISK_ORDER[r["risk"]], -r["gap_to_target"]))


def topic_heatmap(session: Session, school_id: int, class_id: int, subject_id: int) -> dict:
    topics = [(t, d) for t, d in session.execute(select(Topic, Domain).join(Domain, Domain.domain_id == Topic.domain_id)
                                                 .where(Topic.school_id == school_id, Domain.subject_id == subject_id).order_by(Domain.display_order, Topic.topic_id))]
    rows = []
    for stu in class_students(session, school_id, class_id):
        recs = {r["ref"]: r for r in performance_json(session, school_id, stu.student_id, "topic")}
        rows.append(dict(student_id=stu.student_id, name=stu.name, admission_no=stu.admission_no,
                         cells=[None if t.topic_id not in recs else dict(pct=recs[t.topic_id]["pct"], band=recs[t.topic_id]["band"], provisional=recs[t.topic_id]["provisional"],
                                                                         n=recs[t.topic_id]["n_assessments"]) for t, _ in topics]))
    return dict(subject_id=subject_id, topics=[dict(id=t.topic_id, name=t.name, domain=d.name, exam_weight=t.exam_weight) for t, d in topics], students=rows)


def class_summary(session: Session, school_id: int, class_id: int) -> dict:
    stus = class_students(session, school_id, class_id)
    overall = {s.student_id: latest_predictions(session, school_id, s.student_id).get(None) for s in stus}
    risks = [p.risk for p in overall.values() if p]
    ivs = session.scalars(select(Intervention).where(Intervention.school_id == school_id, Intervention.student_id.in_([s.student_id for s in stus]))).all() if stus else []
    last = session.scalar(select(func.max(PredictionRecord.as_of)).where(PredictionRecord.school_id == school_id))
    avg = sum(p.predicted for p in overall.values() if p) / max(1, len(risks))
    return dict(students=len(stus), high=risks.count("High"), medium=risks.count("Medium"), low=risks.count("Low"), predicted_average=round_half_up(avg, 1),
                interventions_running=sum(1 for i in ivs if i.status in ("assigned", "in_progress")), reassessments_to_mark=sum(1 for i in ivs if i.status == "completed"),
                last_recompute=iso(last))
