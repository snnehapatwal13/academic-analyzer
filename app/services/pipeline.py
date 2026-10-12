"""Event-driven pipeline: performance -> trend -> strength & weakness -> prediction -> recommendation.

compute_student() is pure with respect to the database (reads only); store_student() appends the versioned result
rows. Every stored row names the config version and as_of timestamp that produced it, so any past state can be replayed.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Dict, List, Optional

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import Settings, load_config
from app.engines.evidence import (DomainSummary, SubjectFeatures, TopicSummary, load_evidence, subject_features,
                                  summarize_domains, summarize_topics)
from app.engines.performance import (PerfResult, Structure, compute_performance, load_score_frame, load_structure,
                                     store_performance)
from app.engines.prediction import OverallPrediction, Prediction, overall_prediction, predict_subject
from app.engines.priority import PriorityArea, classify_topic, rank_priorities
from app.engines.recommendation import Recommendations, recommend, rules_from_settings
from app.engines.reassessment import subject_shifts
from app.engines.risk import risk_band
from app.models import (Domain, Enrolment, Intervention, PredictionRecord, Recommendation, Student, Subject, Topic)

ACTIVE_STATUSES = ("assigned", "in_progress", "completed")   # a topic in one of these is already being practised


@dataclass
class SubjectResult:
    subject_id: int
    features: SubjectFeatures
    prediction: Prediction
    domain_risk: Dict[int, str]


@dataclass
class StudentResult:
    student_id: int
    perf: List[PerfResult]
    topics: Dict[int, TopicSummary]
    domains: Dict[int, DomainSummary]
    topic_labels: Dict[int, str]
    subjects: Dict[int, SubjectResult]
    overall: Optional[OverallPrediction]
    priorities: List[PriorityArea]
    recommendations: Recommendations


def active_topic_ids(session: Session, school_id: int, student_id: int) -> List[int]:
    return [int(t) for t in session.scalars(
        select(Recommendation.topic_id).join(Intervention, Intervention.rec_id == Recommendation.rec_id)
        .where(Intervention.school_id == school_id, Intervention.student_id == student_id,
               Intervention.status.in_(ACTIVE_STATUSES), Recommendation.topic_id.is_not(None)))]


def compute_student(session: Session, school_id: int, student_id: int, settings: Settings,
                    structure: Optional[Structure] = None, as_of_date: Optional[date] = None,
                    names: Optional[Dict[int, str]] = None) -> StudentResult:
    structure = structure or load_structure(session, school_id)
    names = names or {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == school_id))}
    ev = load_evidence(session, school_id, student_id, structure, as_of_date)
    perf = compute_performance(load_score_frame(session, school_id, student_id, as_of_date), structure, settings)
    topics = summarize_topics(ev, settings) if not ev.empty else {}
    domains = summarize_domains(ev, settings) if not ev.empty else {}
    labels = {tid: classify_topic(t, settings) for tid, t in topics.items()}
    shifts = subject_shifts(topics.values())
    target = settings.student_targets.get(str(student_id))

    feats: Dict[int, SubjectFeatures] = {}
    subjects: Dict[int, SubjectResult] = {}
    for sid in sorted(set(structure.subject_final_max)):
        f = subject_features(ev, structure, sid, settings) if not ev.empty else None
        if f is None:
            continue
        feats[sid] = f
        sub_topics = [t for t in topics.values() if t.subject_id == sid]
        pred = predict_subject(f, settings, shifts.get(sid, 0.0), target, sub_topics, names)
        subjects[sid] = SubjectResult(sid, f, pred, {d.domain_id: risk_band(d.pct, settings.risk) for d in domains.values() if d.subject_id == sid})

    # trend fields ride on the performance rows before they are stored, so no stored row is ever edited
    for r in perf:
        if r.level == "subject" and r.level_ref in feats:
            f = feats[r.level_ref]
            r.trend, r.slope, r.residual_sd = f.trend, f.slope_raw, f.residual_sd
        elif r.level == "domain" and r.level_ref in domains:
            r.trend = domains[r.level_ref].trend
        elif r.level == "topic" and r.level_ref in topics:
            t = topics[r.level_ref]
            r.trend, r.slope, r.residual_sd = t.trend, t.slope, t.residual_sd

    overall = overall_prediction({sid: (s.prediction, structure.subject_final_max[sid], s.features.H_raw) for sid, s in subjects.items()},
                                 settings) if subjects else None
    prios = rank_priorities(topics, settings)
    tested = set(topics)
    untested = {sid: [(int(r.topic_id), float(r.exam_weight)) for r in structure.topics[structure.topics["subject_id"] == sid].itertuples()
                      if int(r.topic_id) not in tested] for sid in feats}
    recs = recommend(prios, topics, feats, labels, untested, rules_from_settings(settings),
                     active_topic_ids(session, school_id, student_id), settings)
    return StudentResult(student_id, perf, topics, domains, labels, subjects, overall, prios, recs)


def store_student(session: Session, school_id: int, student_id: int, res: StudentResult, settings: Settings,
                  config_version: int, now: Optional[datetime] = None) -> Dict[str, list]:
    now = now or datetime.utcnow()
    perf_rows = store_performance(session, school_id, student_id, res.perf, config_version, now)
    pred_rows: List[PredictionRecord] = []
    pred_by_subject: Dict[int, PredictionRecord] = {}
    for sid, s in res.subjects.items():
        f, p = s.features, s.prediction
        factors = dict(p.as_json(), features=dict(H=f.H, R=f.R, slope=f.slope, residual_sd=round(f.residual_sd, 2), n=f.n,
                                                  coverage=round(f.coverage, 1), trend=f.trend),
                       domain_risk={str(k): v for k, v in s.domain_risk.items()})
        row = PredictionRecord(school_id=school_id, student_id=student_id, subject_id=sid, predicted=p.P, low=p.low, high=p.high,
                               confidence=p.confidence, risk=p.risk, factors=factors, scenario="official", model_version="rule-v1",
                               as_of=now, config_version=config_version)
        session.add(row)
        pred_rows.append(row)
        pred_by_subject[sid] = row
    if res.overall:
        o = res.overall
        row = PredictionRecord(school_id=school_id, student_id=student_id, subject_id=None, predicted=o.P, low=o.low, high=o.high,
                               confidence=o.confidence, risk=o.risk, factors=dict(current=round(o.current, 1)), scenario="official",
                               model_version="rule-v1", as_of=now, config_version=config_version)
        session.add(row)
        pred_rows.append(row)
    session.flush()

    # earlier open recommendations are superseded; accepted ones (those with an intervention) stay as they are
    session.execute(update(Recommendation).where(Recommendation.school_id == school_id, Recommendation.student_id == student_id,
                                                 Recommendation.status == "open").values(status="superseded"))
    rec_rows: List[Recommendation] = []
    for r in res.recommendations.topics:
        rec_rows.append(Recommendation(school_id=school_id, student_id=student_id, topic_id=r.topic_id,
                                       pred_id=pred_by_subject[r.subject_id].pred_id if r.subject_id in pred_by_subject else None,
                                       priority_rank=r.rank, priority_score=round(r.priority_score, 2), action_type=r.rule.id,
                                       status="open", as_of=now))
    for e in res.recommendations.extras:
        rec_rows.append(Recommendation(school_id=school_id, student_id=student_id, topic_id=e.topic_ids[0] if e.topic_ids else None,
                                       pred_id=pred_by_subject[e.subject_id].pred_id if e.subject_id in pred_by_subject else None,
                                       priority_rank=None, action_type=e.rule.id, resource_ref=e.why, status="open", as_of=now))
    session.add_all(rec_rows)
    session.flush()
    return dict(performance=perf_rows, predictions=pred_rows, recommendations=rec_rows)


def run_student(session: Session, school_id: int, student_id: int, now: Optional[datetime] = None,
                as_of_date: Optional[date] = None) -> StudentResult:
    version, settings = load_config(session, school_id)
    res = compute_student(session, school_id, student_id, settings, as_of_date=as_of_date)
    store_student(session, school_id, student_id, res, settings, version, now)
    return res


@dataclass
class PipelineReport:
    students: int = 0
    seconds: float = 0.0
    config_version: int = 0
    errors: List[str] = field(default_factory=list)


def run_school(session: Session, school_id: int, student_ids: Optional[List[int]] = None,
               now: Optional[datetime] = None) -> PipelineReport:
    """Recompute every active student (or just student_ids). One failure never stops the rest."""
    t0 = time.time()
    version, settings = load_config(session, school_id)
    structure = load_structure(session, school_id)
    names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == school_id))}
    if student_ids is None:
        student_ids = [int(i) for i in session.scalars(select(Student.student_id).join(Enrolment, Enrolment.student_id == Student.student_id)
                                                      .where(Student.school_id == school_id, Enrolment.status == "active").distinct())]
    rep = PipelineReport(config_version=version)
    now = now or datetime.utcnow()
    for sid in student_ids:
        try:
            with session.begin_nested():
                res = compute_student(session, school_id, sid, settings, structure, names=names)
                store_student(session, school_id, sid, res, settings, version, now)
            rep.students += 1
        except Exception as e:  # noqa: BLE001 - reported, never swallowed silently
            rep.errors.append("student %s: %s" % (sid, e))
    rep.seconds = time.time() - t0
    return rep
