"""Performance engine (FR-05..07): weighted percentage at topic, domain, subject and overall level.

    Level % = sum(w * marks) / sum(w * max) * 100        w = assessment-type weight

Domain and subject sum the underlying marks; they never average the averages below them.
Overall averages subject percentages weighted by each subject's final-exam max marks.
The final exam (is_final), absentees and untagged rows are never inputs.

compute_performance() is pure (DataFrames in, results out) so it can be tested without a database.
Results are stored append-only by store_performance(); trend fields are filled in by the trend engine
before storing, so no stored row is ever edited.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Dict, List, Optional

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, load_config
from app.engines.classify import band_for, is_provisional
from app.models import (Assessment, AssessmentType, Domain, PerformanceRecord, Score, Subject, Topic)

LEVELS = ("topic", "domain", "subject", "overall")
FRAME_COLUMNS = ["assessment_id", "topic_id", "marks", "max_marks", "weight", "is_final", "absent", "date"]


@dataclass
class Structure:
    """Academic hierarchy for one school: topic -> domain -> subject, with exam weights and final max marks."""
    topics: pd.DataFrame            # topic_id, domain_id, subject_id, exam_weight
    subject_final_max: Dict[int, float]


@dataclass
class PerfResult:
    level: str
    level_ref: Optional[int]        # topic_id / domain_id / subject_id; None for overall
    pct: float
    band: str
    n_assessments: int
    provisional: bool
    inputs: List[int] = field(default_factory=list)   # assessment ids behind this number
    trend: Optional[str] = None     # set by the trend engine (subject and domain levels)
    slope: Optional[float] = None
    residual_sd: Optional[float] = None


def load_structure(session: Session, school_id: int) -> Structure:
    rows = session.execute(
        select(Topic.topic_id, Topic.domain_id, Domain.subject_id, Topic.exam_weight)
        .join(Domain, Domain.domain_id == Topic.domain_id).where(Topic.school_id == school_id)).all()
    topics = pd.DataFrame(rows, columns=["topic_id", "domain_id", "subject_id", "exam_weight"])
    finals = {s.subject_id: s.final_max_marks for s in session.scalars(
        select(Subject).where(Subject.school_id == school_id))}
    return Structure(topics, finals)


def load_score_frame(session: Session, school_id: int, student_id: int,
                     as_of_date: Optional[date] = None) -> pd.DataFrame:
    """All score rows for one student, joined to assessment date and type weight. as_of_date replays the past."""
    q = (select(Score.assessment_id, Score.topic_id, Score.marks_obtained, Score.max_marks, AssessmentType.weight,
                AssessmentType.is_final, Score.absent_flag, Assessment.date)
         .join(Assessment, Assessment.assessment_id == Score.assessment_id)
         .join(AssessmentType, AssessmentType.type_id == Assessment.type_id)
         .where(Score.school_id == school_id, Score.student_id == student_id, Assessment.status == "published"))      # drafts never count
    if as_of_date is not None:
        q = q.where(Assessment.date <= as_of_date)
    return pd.DataFrame(session.execute(q).all(), columns=FRAME_COLUMNS)


def _eligible(frame: pd.DataFrame, structure: Structure) -> pd.DataFrame:
    df = frame[(~frame["absent"].astype(bool)) & (~frame["is_final"].astype(bool))
               & (frame["weight"] > 0) & frame["topic_id"].notna() & (frame["max_marks"] > 0)].copy()
    df["topic_id"] = df["topic_id"].astype(int)
    df = df.merge(structure.topics[["topic_id", "domain_id", "subject_id"]], on="topic_id", how="inner")
    df["wm"] = df["weight"] * df["marks"]
    df["wM"] = df["weight"] * df["max_marks"]
    return df


def compute_performance(frame: pd.DataFrame, structure: Structure, settings: Settings) -> List[PerfResult]:
    df = _eligible(frame, structure)
    if df.empty:
        return []
    min_n, bands = settings.strength.min_assessments, settings.bands
    results: List[PerfResult] = []

    def make(level: str, ref: Optional[int], pct: float, ids: List[int]) -> PerfResult:
        return PerfResult(level, ref, pct, band_for(pct, bands), len(ids), is_provisional(len(ids), min_n), ids)

    subject_pct: Dict[int, float] = {}
    for level, key in (("topic", "topic_id"), ("domain", "domain_id"), ("subject", "subject_id")):
        for ref, g in df.groupby(key):
            pct = 100.0 * g["wm"].sum() / g["wM"].sum()
            ids = sorted(int(i) for i in g["assessment_id"].unique())
            results.append(make(level, int(ref), pct, ids))
            if level == "subject":
                subject_pct[int(ref)] = pct

    total_max = sum(structure.subject_final_max.get(s, 100.0) for s in subject_pct)
    overall = sum(p * structure.subject_final_max.get(s, 100.0) for s, p in subject_pct.items()) / total_max
    results.append(make("overall", None, overall, sorted(int(i) for i in df["assessment_id"].unique())))
    return results


def store_performance(session: Session, school_id: int, student_id: int, results: List[PerfResult],
                      config_version: int, as_of: Optional[datetime] = None) -> List[PerformanceRecord]:
    as_of = as_of or datetime.utcnow()
    rows = [PerformanceRecord(school_id=school_id, student_id=student_id, level=r.level, level_ref=r.level_ref,
                              pct=r.pct, band=r.band, n_assessments=r.n_assessments, trend=r.trend, slope=r.slope,
                              residual_sd=r.residual_sd, provisional=r.provisional, as_of=as_of,
                              config_version=config_version, inputs=r.inputs) for r in results]
    session.add_all(rows)
    session.flush()
    return rows


def run_performance(session: Session, school_id: int, student_id: int, as_of_date: Optional[date] = None,
                    now: Optional[datetime] = None) -> List[PerformanceRecord]:
    """Load config + evidence, compute all four levels and append the records."""
    version, settings = load_config(session, school_id)
    results = compute_performance(load_score_frame(session, school_id, student_id, as_of_date),
                                  load_structure(session, school_id), settings)
    return store_performance(session, school_id, student_id, results, version, now)
