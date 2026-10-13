"""Versioned per-school analytics settings. All PRD defaults live here and nowhere else."""
from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Optional, Tuple

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AnalyticsConfig, AssessmentType


class Bands(BaseModel):
    strong: float = 80
    average: float = 60
    needs_improvement: float = 40  # below this -> Weak


class StrengthRules(BaseModel):
    strength_pct: float = 80
    strength_latest: float = 70
    weakness_pct: float = 60
    inconsistent_sd: float = 12
    min_assessments: int = 2  # labels stay provisional below this


class TrendRules(BaseModel):
    min_assessments: int = 3
    strong_mean: float = 80
    strong_min: float = 70
    weak_mean: float = 40
    weak_max: float = 50
    fluctuating_sd: float = 8
    slope_threshold: float = 2
    factor_declining: float = 1.25
    factor_flat: float = 1.0
    factor_improving: float = 0.8


class PriorityRules(BaseModel):
    target: float = 75
    top_n_per_subject: int = 3


class PredictionRules(BaseModel):
    w_h: float = 0.4
    w_r: float = 0.6
    recent_n: int = 3
    trend_clamp: float = 5
    range_base: float = 3
    range_cap: float = 10
    low_coverage_pct: float = 70
    low_coverage_add: float = 2
    few_assessments: int = 4
    few_assessments_add: float = 2
    high_conf_n: int = 6
    high_conf_coverage: float = 80
    high_conf_sd: float = 5
    low_conf_n: int = 3
    low_conf_coverage: float = 50
    low_conf_sd: float = 10


class RiskRules(BaseModel):
    low_min: float = 75
    medium_min: float = 55
    pass_mark: float = 33
    student_target: Optional[float] = None  # when set, replaces the pass-mark escalation rule


class RecommendationRules(BaseModel):
    max_active_topics: int = 3
    cycle_days: int = 14
    exit_pct: float = 60  # topic leaves the loop at this % on two assessments
    coverage_trigger: float = 70


class WhatIfRules(BaseModel):
    rho: float = 0.7              # realisation factor: planned improvement rarely transfers in full
    gain_under_50: float = 20     # 'practice completed' gain for topics under 50%
    gain_50_to_59: float = 12     # ... and for topics at 50-59%


class RuleConfig(BaseModel):
    id: str
    condition: str
    action: str
    load: str
    on: bool = True
    custom: bool = False


def default_rule_configs() -> List[RuleConfig]:
    return [
        RuleConfig(id="weak", condition="Topic Weak (< 40%)", action="Re-teach basics: notes or video, 10 easy questions, teacher check-in", load="3 sessions / week"),
        RuleConfig(id="ni", condition="Topic Needs improvement (40-59%)", action="Targeted practice set of 15 mixed questions", load="2 sessions / week"),
        RuleConfig(id="fluct", condition="Topic Average but Fluctuating", action="Timed mixed practice plus an error log", load="1 session / week"),
        RuleConfig(id="decl", condition="Subject trend Declining", action="Teacher conversation; revisit the last two topics taught", load="Once"),
        RuleConfig(id="cov", condition="Coverage below 70%", action="Schedule an assessment on untested high-weight topics", load="Once"),
        RuleConfig(id="str", condition="Topic Strength", action="Challenge questions; optional peer-tutor role", load="Optional"),
    ]


class Settings(BaseModel):
    bands: Bands = Field(default_factory=Bands)
    strength: StrengthRules = Field(default_factory=StrengthRules)
    trend: TrendRules = Field(default_factory=TrendRules)
    priority: PriorityRules = Field(default_factory=PriorityRules)
    prediction: PredictionRules = Field(default_factory=PredictionRules)
    risk: RiskRules = Field(default_factory=RiskRules)
    recommendation: RecommendationRules = Field(default_factory=RecommendationRules)
    what_if: WhatIfRules = Field(default_factory=WhatIfRules)
    rules: List[RuleConfig] = Field(default_factory=default_rule_configs)   # school-editable, versioned with the config
    student_targets: Dict[str, float] = Field(default_factory=dict)         # student_id -> target %, replaces the pass-mark rule


# (name, weight, is_final) - PRD "Assessment-type weights"; editable per school.
DEFAULT_ASSESSMENT_TYPES = [
    ("Pre-board", 3.0, False),
    ("Half Yearly", 2.0, False),
    ("PT1", 1.5, False),
    ("PT2", 1.5, False),
    ("Unit test", 1.5, False),
    ("Class test", 1.0, False),
    ("Reassessment", 1.0, False),
    ("Quiz", 0.5, False),
    ("Assignment", 0.5, False),
    ("Practice test", 0.25, False),
    ("Yearly", 0.0, True),  # final exam: the prediction target, never an input
]


def _deep_merge(base: dict, override: dict) -> dict:
    out = dict(base)
    for k, v in override.items():
        out[k] = _deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def latest_version(session: Session, school_id: int) -> Optional[int]:
    return session.scalar(select(func.max(AnalyticsConfig.version)).where(AnalyticsConfig.school_id == school_id))


def save_config(session: Session, school_id: int, settings: Settings, note: Optional[str] = None, by: Optional[str] = None) -> int:
    """Append a new version (never edit in place) and return its number."""
    version = (latest_version(session, school_id) or 0) + 1
    session.add(AnalyticsConfig(school_id=school_id, version=version, config=settings.model_dump(), created_at=datetime.utcnow(),
                                note=note, created_by=by))
    session.flush()
    return version


def load_config(session: Session, school_id: int, version: Optional[int] = None) -> Tuple[int, Settings]:
    """Latest (or given) version for a school; creates v1 from PRD defaults if none exists."""
    if latest_version(session, school_id) is None:
        save_config(session, school_id, Settings())
    version = version or latest_version(session, school_id)
    row = session.scalar(select(AnalyticsConfig).where(AnalyticsConfig.school_id == school_id,
                                                       AnalyticsConfig.version == version))
    if row is None:
        raise KeyError(f"config v{version} not found for school {school_id}")
    return row.version, Settings.model_validate(row.config)


def update_config(session: Session, school_id: int, overrides: dict, note: Optional[str] = None,
                  by: Optional[str] = None) -> Tuple[int, Settings]:
    """Deep-merge overrides onto the latest config and save as a new version."""
    _, current = load_config(session, school_id)
    merged = Settings.model_validate(_deep_merge(current.model_dump(), overrides))
    return save_config(session, school_id, merged, note, by), merged


def seed_assessment_types(session: Session, school_id: int) -> Dict[str, AssessmentType]:
    existing = {t.name: t for t in session.scalars(select(AssessmentType).where(AssessmentType.school_id == school_id))}
    for name, weight, is_final in DEFAULT_ASSESSMENT_TYPES:
        if name not in existing:
            t = AssessmentType(school_id=school_id, name=name, weight=weight, is_final=is_final)
            session.add(t)
            existing[name] = t
    session.flush()
    return existing
