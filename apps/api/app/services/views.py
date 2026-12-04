"""Read models for the dashboards. Lists read the latest stored result rows; the drill-down detail re-derives the same
numbers with the same engines so it always agrees with what the pipeline stores (and lists the assessments behind them)."""
from __future__ import annotations

from datetime import datetime
from typing import Dict, Iterable, List, Optional, Set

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
from app.models import AcademicYear as AcademicYearRef
from app.models import (Assessment, AssessmentType, Class, Domain, Enrolment, Intervention, PerformanceRecord, PredictionRecord, Recommendation, Score, Student, Subject, Topic)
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


def subject_history(session: Session, school_id: int, student_id: int, sid: int, ev, structure, settings: Settings, target) -> List[dict]:
    """Prediction history: the rule replayed after each assessment, then the stored records that moved because of a reassessment."""
    from app.engines.evidence import subject_features
    from app.engines.prediction import predict_subject
    out: List[dict] = []
    full = subject_features(ev, structure, sid, settings)
    for k in range(2, (full.n if full else 0) + 1):
        f = subject_features(ev, structure, sid, settings, k)
        p = predict_subject(f, settings, 0.0, target)
        last = f.points[-1]
        out.append(dict(kind="assessment", assessment_id=last["assessment_id"], event="After " + last["title"], date=iso(last["date"].date()), P=p.P, low=p.low,
                        high=p.high, confidence=p.confidence, risk=p.risk, escalated=p.escalated))
    prev = None
    for r in session.scalars(select(PredictionRecord).where(PredictionRecord.school_id == school_id, PredictionRecord.student_id == student_id, PredictionRecord.subject_id == sid,
                                                            PredictionRecord.scenario == "official").order_by(PredictionRecord.as_of, PredictionRecord.pred_id)):
        shift = (r.factors or {}).get("shift", 0)
        if shift and (prev is None or r.predicted != prev):
            out.append(dict(kind="reassessment", assessment_id=None, event="Reassessment", date=iso(r.as_of.date()), P=r.predicted, low=r.low, high=r.high,
                            confidence=r.confidence, risk=r.risk, escalated=bool((r.factors or {}).get("escalation")) and r.risk != (r.factors or {}).get("base_risk")))
            prev = r.predicted
    return out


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
    atype = {} if ev.empty else ev.drop_duplicates("assessment_id").set_index("assessment_id")["type_name"].to_dict()
    open_recs: Dict[int, int] = {}
    for r in session.scalars(select(Recommendation).where(Recommendation.school_id == school_id, Recommendation.student_id == student_id, Recommendation.status == "open",
                                                           Recommendation.priority_rank.is_not(None)).order_by(Recommendation.rec_id)):
        open_recs[r.topic_id] = r.rec_id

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
                         points=[dict(assessment_id=x["assessment_id"], title=x["title"], type=atype.get(x["assessment_id"]), date=iso(x["date"].date()), weight=x["weight"],
                                      m=round(x["m"], 2), M=x["M"], pct=round(x["pct"], 2), in_recent=x["assessment_id"] in recent_ids) for x in f.points],
                         prediction=dict(P=p.P, base=p.base, shift=round(p.shift, 2), trend_adjustment=p.trend_adj, h=p.h, range_parts=[[n, round(v, 2)] for n, v in p.h_parts],
                                         low=p.low, high=p.high, confidence=p.confidence, confidence_reason=p.confidence_why, base_risk=p.base_risk, risk=p.risk,
                                         escalated=p.escalated, escalation=p.reasons, factors=p.factors),
                         history=subject_history(session, school_id, student_id, sid, ev, structure, settings, target),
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
        student=dict(id=stu.student_id, name=stu.name, admission_no=stu.admission_no, section=enrol.section if enrol else None, target=target,
                     grade=(session.get(Class, enrol.class_id).grade if enrol else None), roll_no=enrol.roll_no if enrol else None),
        as_of=iso(latest_as_of(session, PredictionRecord, school_id, student_id)), config_version=version, overall=overall, subjects=subs, priorities=prios,
        recommendations=dict(
            topics=[dict(topic_id=r.topic_id, topic=names[r.topic_id].name, subject_id=r.subject_id, subject=subjects[r.subject_id].name, pct=round(r.pct, 2),
                         priority_score=round(r.priority_score, 2), rank=r.rank, rec_id=open_recs.get(r.topic_id), rule_id=r.rule.id, action=r.rule.action, load=r.rule.load) for r in recs.topics],
            extras=[dict(kind=e.kind, subject_id=e.subject_id, subject=subjects[e.subject_id].name, rule_id=e.rule.id, action=e.rule.action, load=e.rule.load, why=e.why,
                         topics=[names[t].name for t in e.topic_ids]) for e in recs.extras],
            blocked_by_limit=recs.blocked_by_limit),
        interventions=[dict(id=i.intervention_id, rec_id=i.rec_id, topic=names[r.topic_id].name if r.topic_id else None, subject_id=domains[names[r.topic_id].domain_id].subject_id if r.topic_id else None,
                            status=i.status, start=iso(i.start_date), due=iso(i.due_date), completed_at=iso(i.completed_at), reassessment_id=i.reassessment_id, result=i.result,
                            subject=subjects[domains[names[r.topic_id].domain_id].subject_id].name if r.topic_id else None,
                            rule_id=r.action_type, action=rules[r.action_type].action if r.action_type in rules else None) for i, r in ivs])


def class_students(session: Session, school_id: int, class_id: int, only: Optional[Set[int]] = None) -> List[Student]:
    """Active students of a class. `only` limits them to the ones the caller may see (None = everyone)."""
    stmt = (select(Student).join(Enrolment, Enrolment.student_id == Student.student_id)
            .where(Student.school_id == school_id, Enrolment.class_id == class_id, Enrolment.status == "active").order_by(Student.student_id))
    if only is not None:
        stmt = stmt.where(Student.student_id.in_(only)) if only else stmt.where(Student.student_id == -1)
    return list(session.scalars(stmt))


def risk_queue(session: Session, school_id: int, class_id: int, subject_id: Optional[int] = None, only: Optional[Set[int]] = None) -> List[dict]:
    _, settings = load_config(session, school_id)
    sub_names = {s.subject_id: s.name for s in session.scalars(select(Subject).where(Subject.school_id == school_id))}
    topic_names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == school_id))}
    out = []
    for stu in class_students(session, school_id, class_id, only):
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


def topic_heatmap(session: Session, school_id: int, class_id: int, subject_id: int, only: Optional[Set[int]] = None, assessment_id: Optional[int] = None) -> dict:
    """Students against the topics of one subject.

    Without `assessment_id` each cell is the topic's result over every assessment so far. With one, it is the result of that single test.
    The reply also lists the assessments taken (with class results) and gives each student an overall % and a % per assessment."""
    from app.engines.classify import band_for
    _, settings = load_config(session, school_id)
    topics = [(t, d) for t, d in session.execute(select(Topic, Domain).join(Domain, Domain.domain_id == Topic.domain_id)
                                                 .where(Topic.school_id == school_id, Domain.subject_id == subject_id).order_by(Domain.display_order, Topic.topic_id))]
    students = class_students(session, school_id, class_id, only)
    ids = [st.student_id for st in students]

    taken = list(session.scalars(select(Assessment).where(Assessment.school_id == school_id, Assessment.class_id == class_id, Assessment.subject_id == subject_id,
                                                          Assessment.status == "published", Assessment.for_student_id.is_(None)).order_by(Assessment.date, Assessment.assessment_id)))
    # marks per (student, assessment) and per (student, assessment, topic), for the students in view
    tot: Dict[tuple, list] = {}
    by_topic: Dict[tuple, list] = {}
    if ids and taken:
        for aid, sid, tid, got, mx in session.execute(select(Score.assessment_id, Score.student_id, Score.topic_id, func.sum(Score.marks_obtained), func.sum(Score.max_marks))
                                                      .where(Score.school_id == school_id, Score.assessment_id.in_([a.assessment_id for a in taken]), Score.student_id.in_(ids))
                                                      .group_by(Score.assessment_id, Score.student_id, Score.topic_id)):
            t = tot.setdefault((sid, aid), [0.0, 0.0])
            t[0] += got or 0.0
            t[1] += mx or 0.0
            by_topic[(sid, aid, tid)] = [got or 0.0, mx or 0.0]
    pct = lambda g, m: None if not m else round(100.0 * g / m, 1)       # noqa: E731
    types = {t.type_id: t.name for t in session.scalars(select(AssessmentType).where(AssessmentType.school_id == school_id))}
    listing = []
    for a in taken:
        res = [pct(*tot[(sid, a.assessment_id)]) for sid in ids if (sid, a.assessment_id) in tot]
        res = [x for x in res if x is not None]
        listing.append(dict(id=a.assessment_id, title=a.title, date=a.date.isoformat(), type=types.get(a.type_id, ""), max_marks=a.max_marks, students=len(res),
                            average=round(sum(res) / len(res), 1) if res else None, highest=max(res) if res else None, lowest=min(res) if res else None,
                            passed=sum(x >= settings.risk.pass_mark for x in res)))

    rows = []
    for stu in students:
        sid = stu.student_id
        per_test = {str(a.assessment_id): pct(*tot[(sid, a.assessment_id)]) for a in taken if (sid, a.assessment_id) in tot}
        pool = [a.assessment_id for a in taken if (sid, a.assessment_id) in tot and (assessment_id is None or a.assessment_id == assessment_id)]
        overall = pct(sum(tot[(sid, x)][0] for x in pool), sum(tot[(sid, x)][1] for x in pool)) if pool else None
        if assessment_id is None:
            recs = {r["ref"]: r for r in performance_json(session, school_id, sid, "topic")}
            cells = [None if t.topic_id not in recs else dict(pct=recs[t.topic_id]["pct"], band=recs[t.topic_id]["band"], provisional=recs[t.topic_id]["provisional"],
                                                              n=recs[t.topic_id]["n_assessments"]) for t, _ in topics]
        else:
            cells = []
            for t, _ in topics:
                g, m = by_topic.get((sid, assessment_id, t.topic_id), [0.0, 0.0])
                p = pct(g, m)
                cells.append(None if p is None else dict(pct=p, band=band_for(p, settings.bands), provisional=False, n=1))
        rows.append(dict(student_id=sid, name=stu.name, admission_no=stu.admission_no, cells=cells, overall=overall,
                         overall_band=None if overall is None else band_for(overall, settings.bands), tests=per_test))
    return dict(subject_id=subject_id, assessment_id=assessment_id, assessments=listing, bands=dict(strong=settings.bands.strong, average=settings.bands.average, needs_improvement=settings.bands.needs_improvement),
                topics=[dict(id=t.topic_id, name=t.name, domain=d.name, exam_weight=t.exam_weight) for t, d in topics], students=rows)


def class_summary(session: Session, school_id: int, class_id: int, only: Optional[Set[int]] = None) -> dict:
    stus = class_students(session, school_id, class_id, only)
    overall = {s.student_id: latest_predictions(session, school_id, s.student_id).get(None) for s in stus}
    risks = [p.risk for p in overall.values() if p]
    ivs = session.scalars(select(Intervention).where(Intervention.school_id == school_id, Intervention.student_id.in_([s.student_id for s in stus]))).all() if stus else []
    last = session.scalar(select(func.max(PredictionRecord.as_of)).where(PredictionRecord.school_id == school_id))
    avg = sum(p.predicted for p in overall.values() if p) / max(1, len(risks))
    return dict(students=len(stus), high=risks.count("High"), medium=risks.count("Medium"), low=risks.count("Low"), predicted_average=round_half_up(avg, 1),
                interventions_running=sum(1 for i in ivs if i.status in ("assigned", "in_progress")), reassessments_to_mark=sum(1 for i in ivs if i.status == "completed"),
                last_recompute=iso(last))


# ------------------------------------------------------------------ bundles for the web UI
ERP_TERMS = {"Pre-board": "Pre-board", "Half Yearly": "Half Yearly", "PT1": "PT1", "PT2": "PT2", "Yearly": "Yearly"}
DEFAULT_TYPES = {"Pre-board", "Half Yearly", "PT1", "PT2", "Unit test", "Class test", "Reassessment", "Quiz", "Assignment", "Practice test", "Yearly"}


def structure_json(session: Session, school_id: int, class_id: int) -> List[dict]:
    out = []
    for s in session.scalars(select(Subject).where(Subject.school_id == school_id, Subject.class_id == class_id).order_by(Subject.subject_id)):
        doms = []
        for d in session.scalars(select(Domain).where(Domain.subject_id == s.subject_id).order_by(Domain.display_order, Domain.domain_id)):
            topics = session.scalars(select(Topic).where(Topic.domain_id == d.domain_id).order_by(Topic.topic_id)).all()
            doms.append(dict(id=d.domain_id, name=d.name, topics=[dict(id=t.topic_id, name=t.name, exam_weight=t.exam_weight) for t in topics]))
        out.append(dict(id=s.subject_id, name=s.name, final_max_marks=s.final_max_marks, domains=doms))
    return out


def types_json(session: Session, school_id: int) -> List[dict]:
    from app.models import AssessmentType
    used = {t for t in session.scalars(select(Assessment.type_id).where(Assessment.school_id == school_id).distinct())}
    return [dict(id=t.type_id, name=t.name, weight=t.weight, is_final=t.is_final, used=t.type_id in used or t.is_final or t.name == "Reassessment",
                 erp=ERP_TERMS.get(t.name, "—"), custom=t.name not in DEFAULT_TYPES)
            for t in session.scalars(select(AssessmentType).where(AssessmentType.school_id == school_id).order_by(AssessmentType.type_id))]


def assessments_json(session: Session, school_id: int, class_id: int) -> List[dict]:
    from app.models import AssessmentType, Score
    from app.engines.evidence import REASSESSMENT
    tags: Dict[int, set] = {}
    for aid, tid in session.execute(select(Score.assessment_id, Score.topic_id).join(Assessment, Assessment.assessment_id == Score.assessment_id)
                                    .where(Score.school_id == school_id, Assessment.class_id == class_id, Score.topic_id.is_not(None)).distinct()):
        tags.setdefault(aid, set()).add(tid)
    out = []
    for a, t in session.execute(select(Assessment, AssessmentType).join(AssessmentType, AssessmentType.type_id == Assessment.type_id)
                                .where(Assessment.school_id == school_id, Assessment.class_id == class_id).order_by(Assessment.date, Assessment.assessment_id)):
        scored = a.assessment_id in tags
        kind = "reassessment" if t.name == REASSESSMENT else ("planned" if a.erp_exam_ref is None and not scored else "synced")
        topics = sorted(tags.get(a.assessment_id, [])) if kind != "planned" else [p[0] for p in (a.plan or [])]
        out.append(dict(id=a.assessment_id, subject_id=a.subject_id, title=a.title, type_id=t.type_id, type=t.name, weight=t.weight, date=iso(a.date),
                        max_marks=a.max_marks, kind=kind, topics=topics, plan=a.plan, erp_exam_ref=a.erp_exam_ref))
    return out


def interventions_json(session: Session, school_id: int, student_ids: Optional[List[int]] = None) -> List[dict]:
    q = (select(Intervention, Recommendation, Student, Topic, Domain)
         .join(Recommendation, Recommendation.rec_id == Intervention.rec_id).join(Student, Student.student_id == Intervention.student_id)
         .outerjoin(Topic, Topic.topic_id == Recommendation.topic_id).outerjoin(Domain, Domain.domain_id == Topic.domain_id)
         .where(Intervention.school_id == school_id))
    if student_ids is not None:
        q = q.where(Intervention.student_id.in_(student_ids))
    return [dict(id=i.intervention_id, rec_id=i.rec_id, student_id=i.student_id, student=s.name, subject_id=d.subject_id if d else None,
                 topic_id=r.topic_id, topic=t.name if t else None, rule_id=r.action_type, status=i.status, assigned_by=i.assigned_by,
                 start=iso(i.start_date), due=iso(i.due_date), completed=iso(i.completed_at.date()) if i.completed_at else None,
                 reassessment_id=i.reassessment_id, result=i.result)
            for i, r, s, t, d in session.execute(q.order_by(Intervention.intervention_id))]


def requests_json(session: Session, school_id: int, student_id: Optional[int] = None, student_ids: Optional[Iterable[int]] = None) -> List[dict]:
    from app.models import StudentRequest
    q = (select(StudentRequest, Student, Topic, Domain).join(Student, Student.student_id == StudentRequest.student_id)
         .join(Topic, Topic.topic_id == StudentRequest.topic_id).join(Domain, Domain.domain_id == Topic.domain_id)
         .where(StudentRequest.school_id == school_id))
    if student_id is not None:
        q = q.where(StudentRequest.student_id == student_id)
    if student_ids is not None:
        q = q.where(StudentRequest.student_id.in_(list(student_ids)))
    return [dict(id=r.request_id, student_id=r.student_id, student=s.name, topic_id=r.topic_id, topic=t.name, subject_id=d.subject_id, kind=r.kind,
                 message=r.message, status=r.status, reason=r.reason, created=iso(r.created_at.date()), decided=iso(r.decided_at))
            for r, s, t, d in session.execute(q.order_by(StudentRequest.request_id))]


def config_json(session: Session, school_id: int) -> dict:
    from app.models import AnalyticsConfig
    version, settings = load_config(session, school_id)
    hist = [dict(version=c.version, saved=iso(c.created_at), by=c.created_by, note=c.note)
            for c in session.scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == school_id).order_by(AnalyticsConfig.version))]
    return dict(version=version, settings=settings.model_dump(), history=hist)


def demo_today(session: Session, school_id: int, class_id: int) -> str:
    """The day the demo happens: two days after the last assessment that has marks. Real deployments use the real date."""
    from datetime import timedelta
    from app.models import AssessmentType, Score
    from app.engines.evidence import REASSESSMENT
    last = session.scalar(select(func.max(Assessment.date)).join(Score, Score.assessment_id == Assessment.assessment_id)
                          .join(AssessmentType, AssessmentType.type_id == Assessment.type_id)
                          .where(Assessment.school_id == school_id, Assessment.class_id == class_id, AssessmentType.name != REASSESSMENT))
    return iso((last or datetime.utcnow().date()) + timedelta(days=2))


def class_bundle(session: Session, school_id: int, class_id: int, only: Optional[Set[int]] = None) -> dict:
    stus = class_students(session, school_id, class_id, only)
    c = session.get(Class, class_id)
    from app.services.jobs import get_runner
    return dict(**{"class": dict(id=c.class_id, grade=c.grade, academic_year=c.academic_year)}, today=demo_today(session, school_id, class_id),
                config=config_json(session, school_id), types=types_json(session, school_id), structure=structure_json(session, school_id, class_id),
                assessments=assessments_json(session, school_id, class_id), students=[student_detail(session, school_id, s.student_id) for s in stus],
                interventions=interventions_json(session, school_id, [s.student_id for s in stus]), requests=requests_json(session, school_id, student_ids=[x.student_id for x in stus]),
                jobs=get_runner().recent(school_id), last_recompute=iso(session.scalar(select(func.max(PredictionRecord.as_of)).where(PredictionRecord.school_id == school_id))))


def student_bundle(session: Session, school_id: int, student_id: int) -> dict:
    enrol = session.scalar(select(Enrolment).where(Enrolment.school_id == school_id, Enrolment.student_id == student_id))
    cid = enrol.class_id
    c = session.get(Class, cid)
    return dict(**{"class": dict(id=c.class_id, grade=c.grade, academic_year=c.academic_year)}, today=demo_today(session, school_id, cid),
                config=config_json(session, school_id), types=types_json(session, school_id), structure=structure_json(session, school_id, cid),
                assessments=assessments_json(session, school_id, cid),
                students=[student_detail(session, school_id, student_id)], interventions=interventions_json(session, school_id, [student_id]),
                requests=requests_json(session, school_id, student_id), jobs=[],
                last_recompute=iso(latest_as_of(session, PredictionRecord, school_id, student_id)))


def school_needs_help(session: Session, school_id: int, limit: int = 12) -> dict:
    """Students at High or Medium overall risk across the current year's classes, High first. `counts` covers everyone, `students` the first `limit`."""
    cur = session.scalar(select(Class.academic_year).join(AcademicYearRef, AcademicYearRef.label == Class.academic_year)
                         .where(Class.school_id == school_id, AcademicYearRef.is_current.is_(True)).limit(1))
    classes = list(session.scalars(select(Class).where(Class.school_id == school_id, Class.academic_year == cur).order_by(Class.grade))) if cur else []
    rows = []
    for c in classes:
        for r in risk_queue(session, school_id, c.class_id):
            if r["risk"] in ("High", "Medium"):
                rows.append(dict(student_id=r["student_id"], name=r["name"], grade=c.grade, class_id=c.class_id, risk=r["risk"], predicted=r["predicted"],
                                 low=r["low"], high=r["high"], gap_to_target=r["gap_to_target"], focus=r["top_priority"]))
    rows.sort(key=lambda r: (RISK_ORDER[r["risk"]], -r["gap_to_target"]))
    return dict(counts=dict(High=sum(r["risk"] == "High" for r in rows), Medium=sum(r["risk"] == "Medium" for r in rows)), students=rows[:limit])


def assessment_analysis(session: Session, school_id: int, limit: int = 200) -> List[dict]:
    """One line per published test or exam: how many students sat it, the average, the spread, how many passed and how many were weak."""
    _, settings = load_config(session, school_id)
    pass_mark, weak_below = settings.risk.pass_mark, settings.bands.needs_improvement
    stmt = (select(Assessment.assessment_id, Assessment.title, Assessment.date, Class.grade, Subject.name, AssessmentType.name, Score.student_id,
                   func.sum(Score.marks_obtained), func.sum(Score.max_marks))
            .join(Score, Score.assessment_id == Assessment.assessment_id)
            .join(Class, Class.class_id == Assessment.class_id)
            .join(Subject, Subject.subject_id == Assessment.subject_id)
            .join(AssessmentType, AssessmentType.type_id == Assessment.type_id)
            .where(Assessment.school_id == school_id, Assessment.status == "published", Assessment.for_student_id.is_(None))
            .group_by(Assessment.assessment_id, Assessment.title, Assessment.date, Class.grade, Subject.name, AssessmentType.name, Score.student_id))
    by: Dict[int, dict] = {}
    for aid, title, day, grade, subject, kind, _sid, got, mx in session.execute(stmt):
        if not mx:
            continue
        a = by.setdefault(aid, dict(assessment_id=aid, title=title, date=day.isoformat(), grade=grade, subject=subject, type=kind, pcts=[]))
        a["pcts"].append(100.0 * got / mx)
    out = []
    for a in by.values():
        p = a.pop("pcts")
        out.append(dict(a, students=len(p), average=round(sum(p) / len(p), 1), highest=round(max(p), 1), lowest=round(min(p), 1),
                        passed=sum(x >= pass_mark for x in p), weak=sum(x < weak_below for x in p)))
    return sorted(out, key=lambda a: (a["date"], a["assessment_id"]), reverse=True)[:limit]
