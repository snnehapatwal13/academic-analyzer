"""Evidence frames and per-topic / per-subject summaries shared by the trend, priority and prediction engines.

An evidence row is one student's marks on one topic of one assessment. Absentees, the final exam and untagged
rows never appear. Reassessments are kept (they update topic %) but flagged so the subject trend, H and R skip them.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Dict, List, Optional

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.engines.classify import band_for
from app.engines.performance import Structure
from app.engines.trend import fit_line, trend_label
from app.models import Assessment, AssessmentType, Score

REASSESSMENT = "Reassessment"
RAW_COLUMNS = ["assessment_id", "title", "date", "type_name", "weight", "is_final", "absent", "topic_id", "marks", "max_marks"]
EVIDENCE_COLUMNS = ["assessment_id", "title", "date", "type_name", "weight", "topic_id", "domain_id", "subject_id",
                    "exam_weight", "marks", "max_marks", "is_re"]


def load_evidence(session: Session, school_id: int, student_id: int, structure: Structure,
                  as_of_date: Optional[date] = None) -> pd.DataFrame:
    q = (select(Score.assessment_id, Assessment.title, Assessment.date, AssessmentType.name, AssessmentType.weight,
                AssessmentType.is_final, Score.absent_flag, Score.topic_id, Score.marks_obtained, Score.max_marks)
         .join(Assessment, Assessment.assessment_id == Score.assessment_id)
         .join(AssessmentType, AssessmentType.type_id == Assessment.type_id)
         .where(Score.school_id == school_id, Score.student_id == student_id, Assessment.status == "published"))      # drafts never count
    if as_of_date is not None:
        q = q.where(Assessment.date <= as_of_date)
    return prepare_evidence(pd.DataFrame(session.execute(q).all(), columns=RAW_COLUMNS), structure)


def prepare_evidence(raw: pd.DataFrame, structure: Structure) -> pd.DataFrame:
    df = raw[(~raw["absent"].astype(bool)) & (~raw["is_final"].astype(bool)) & (raw["weight"] > 0)
             & raw["topic_id"].notna() & (raw["max_marks"] > 0)].copy()
    if df.empty:
        return pd.DataFrame(columns=EVIDENCE_COLUMNS)
    df["topic_id"] = df["topic_id"].astype(int)
    df = df.merge(structure.topics, on="topic_id", how="inner")
    df["is_re"] = df["type_name"] == REASSESSMENT
    df["date"] = pd.to_datetime(df["date"])
    return df.sort_values(["date", "assessment_id"], kind="stable").reset_index(drop=True)[EVIDENCE_COLUMNS]


def _per_assessment(df: pd.DataFrame) -> pd.DataFrame:
    """Collapse rows to one line per assessment: m, M, weight, pct, in date order (plain loops: this runs per topic)."""
    cols = ["assessment_id", "title", "date", "weight", "m", "M", "pct"]
    if df.empty:
        return pd.DataFrame(columns=cols)
    agg: dict = {}
    for aid, title, d, w, m, M in zip(df["assessment_id"].tolist(), df["title"].tolist(), df["date"].tolist(), df["weight"].tolist(),
                                      df["marks"].tolist(), df["max_marks"].tolist()):
        a = agg.get(aid)
        if a is None:
            agg[aid] = [aid, title, d, w, m, M]
        else:
            a[4] += m
            a[5] += M
    rows = sorted(agg.values(), key=lambda r: (r[2], r[0]))
    out = pd.DataFrame(rows, columns=cols[:-1])
    out["pct"] = 100.0 * out["m"] / out["M"]
    return out


@dataclass
class TopicSummary:
    topic_id: int
    subject_id: int
    domain_id: int
    exam_weight: float
    pct: float                    # weighted over every assessment, reassessments included
    n: int                        # distinct assessments, reassessments included
    series: List[float]           # per-assessment %, reassessments excluded (the trend input)
    slope: float
    residual_sd: float
    trend: str
    latest: float
    band: str
    inputs: List[int] = field(default_factory=list)
    pct_regular: float = 0.0      # weighted % before any reassessment: the 'old' value in P' = P + sum (new - old) x weight
    reassessed_pct: Optional[float] = None  # % of the latest reassessment: the measured 'new' value, None if never reassessed


def summarize_topics(ev: pd.DataFrame, settings: Settings) -> Dict[int, TopicSummary]:
    out: Dict[int, TopicSummary] = {}
    for tid, g in ev.groupby("topic_id", sort=False):
        w = g["weight"]
        pct = 100.0 * (w * g["marks"]).sum() / (w * g["max_marks"]).sum()
        allp = _per_assessment(g)
        reg = _per_assessment(g[~g["is_re"]])
        series = [float(v) for v in reg["pct"]]
        fit = fit_line(series)
        first = g.iloc[0]
        reg_rows = g[~g["is_re"]]
        pct_reg = (100.0 * (reg_rows["weight"] * reg_rows["marks"]).sum() / (reg_rows["weight"] * reg_rows["max_marks"]).sum()) if len(reg_rows) else pct
        re_pa = _per_assessment(g[g["is_re"]])
        reassessed = float(re_pa["pct"].iloc[-1]) if len(re_pa) else None
        out[int(tid)] = TopicSummary(
            int(tid), int(first["subject_id"]), int(first["domain_id"]), float(first["exam_weight"]), float(pct),
            int(allp.shape[0]), series, fit.slope, fit.residual_sd, trend_label(series, settings.trend),
            float(allp["pct"].iloc[-1]), band_for(pct, settings.bands), [int(a) for a in allp["assessment_id"]], float(pct_reg), reassessed)
    return out


@dataclass
class SubjectFeatures:
    subject_id: int
    points: List[dict]            # per assessment: assessment_id, title, date, weight, m, M, pct
    recent: List[dict]
    H_raw: float
    H: float                      # rounded to 1 dp, as shown and used in the rule
    R: float
    slope_raw: float
    slope: float
    residual_sd: float
    mean: float
    n: int
    coverage: float               # % of the final paper's exam weight assessed so far
    trend: str
    series: List[float]


def subject_features(ev: pd.DataFrame, structure: Structure, subject_id: int, settings: Settings,
                     k: Optional[int] = None) -> Optional[SubjectFeatures]:
    """Features for one subject. k replays the state after the first k regular assessments."""
    from app.engines.trend import round_half_up
    sub = ev[ev["subject_id"] == subject_id]
    pa = _per_assessment(sub[~sub["is_re"]])
    if k is not None:
        pa = pa.iloc[:k]
    if pa.empty:
        return None
    pts = [dict(assessment_id=int(r.assessment_id), title=r.title, date=r.date, weight=float(r.weight), m=float(r.m),
                M=float(r.M), pct=float(r.pct)) for r in pa.itertuples()]
    H = 100.0 * sum(p["weight"] * p["m"] for p in pts) / sum(p["weight"] * p["M"] for p in pts)
    rec = pts[-settings.prediction.recent_n:]
    R = 100.0 * sum(p["weight"] * p["m"] for p in rec) / sum(p["weight"] * p["M"] for p in rec)
    series = [p["pct"] for p in pts]
    fit = fit_line(series)
    allowed = set(structure.topics.loc[structure.topics["subject_id"] == subject_id, "topic_id"])
    tested = set(sub["topic_id"]) & allowed
    cov = 100.0 * float(structure.topics[structure.topics["topic_id"].isin(tested)]["exam_weight"].sum())
    return SubjectFeatures(subject_id, pts, rec, H, round_half_up(H, 1), round_half_up(R, 1), fit.slope,
                           round_half_up(fit.slope, 1), fit.residual_sd, fit.mean, len(pts), cov,
                           trend_label(series, settings.trend), series)


@dataclass
class DomainSummary:
    domain_id: int
    subject_id: int
    pct: float
    band: str
    trend: str
    n: int


def summarize_domains(ev: pd.DataFrame, settings: Settings) -> Dict[int, DomainSummary]:
    out: Dict[int, DomainSummary] = {}
    for did, g in ev.groupby("domain_id", sort=False):
        w = g["weight"]
        pct = 100.0 * (w * g["marks"]).sum() / (w * g["max_marks"]).sum()
        reg = _per_assessment(g[~g["is_re"]])
        out[int(did)] = DomainSummary(int(did), int(g.iloc[0]["subject_id"]), float(pct), band_for(pct, settings.bands),
                                      trend_label([float(v) for v in reg["pct"]], settings.trend), int(_per_assessment(g).shape[0]))
    return out
