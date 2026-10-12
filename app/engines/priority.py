"""Strength and weakness detection plus priority ranking (FR-09).

A topic is labelled Strength or Weakness only when at least two assessments support it; otherwise it is
Provisional: shown, never ranked. Only Weakness labels feed the priority score:

    Priority = (Target - Topic %) x exam_weight x f_trend
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional

from app.config import Settings
from app.engines.evidence import TopicSummary
from app.engines.trend import trend_factor

STRENGTH, AVERAGE_AREA, WEAKNESS, PROVISIONAL = "Strength", "Average area", "Weakness", "Provisional"


def classify_topic(t: TopicSummary, settings: Settings) -> str:
    s = settings.strength
    if t.n < s.min_assessments:
        return PROVISIONAL
    if t.pct < s.weakness_pct:
        return WEAKNESS
    if len(t.series) >= 3 and t.residual_sd >= s.inconsistent_sd:
        return AVERAGE_AREA          # inconsistent scores never count as a strength
    if t.pct >= s.strength_pct and t.latest >= s.strength_latest:
        return STRENGTH
    return AVERAGE_AREA


def priority_score(t: TopicSummary, settings: Settings) -> float:
    return (settings.priority.target - t.pct) * t.exam_weight * trend_factor(t.trend, settings.trend)


@dataclass
class PriorityArea:
    topic_id: int
    subject_id: int
    domain_id: int
    pct: float
    exam_weight: float
    trend: str
    score: float
    rank: int                     # 1-based, within the subject


def label_all(topics: Dict[int, TopicSummary], settings: Settings) -> Dict[int, str]:
    return {tid: classify_topic(t, settings) for tid, t in topics.items()}


def rank_priorities(topics: Dict[int, TopicSummary], settings: Settings) -> List[PriorityArea]:
    """Top N weaknesses per subject, then all subjects merged and sorted by score. Rank restarts per subject."""
    per_subject: Dict[int, List[PriorityArea]] = {}
    for tid, t in topics.items():
        if classify_topic(t, settings) != WEAKNESS:
            continue
        per_subject.setdefault(t.subject_id, []).append(
            PriorityArea(tid, t.subject_id, t.domain_id, t.pct, t.exam_weight, t.trend, priority_score(t, settings), 0))
    out: List[PriorityArea] = []
    for sid, lst in per_subject.items():
        lst.sort(key=lambda a: -a.score)
        for i, a in enumerate(lst[:settings.priority.top_n_per_subject]):
            a.rank = i + 1
            out.append(a)
    return sorted(out, key=lambda a: -a.score)
