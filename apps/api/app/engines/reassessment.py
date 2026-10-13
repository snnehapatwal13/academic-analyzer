"""Reassessment loop maths (FR-15) and what-if scenarios (FR-17, Phase 1.5).

    P' = P + sum over topics of (new_t - old_t) x exam_weight_t              (measured, stored)
    P_scenario = P + rho x sum of delta_t x exam_weight_t                     (hypothetical, never stored)
"""
from __future__ import annotations

from typing import Dict, Optional, Sequence

from app.config import Settings


def topic_shift(old_pct: float, new_pct: float, exam_weight: float) -> float:
    return (new_pct - old_pct) * exam_weight


def total_shift(changes: Sequence[tuple]) -> float:
    """changes: (old_pct, new_pct, exam_weight) per reassessed topic."""
    return sum(topic_shift(o, n, w) for o, n, w in changes)


def left_the_loop(pct_history: Sequence[float], settings: Settings) -> bool:
    """A topic leaves the loop when it reaches the exit % (default 60) on two assessments in a row."""
    last = list(pct_history)[-2:]
    return len(last) == 2 and all(v >= settings.recommendation.exit_pct for v in last)


def scenario_gain(pct: float, settings: Settings) -> Optional[float]:
    """Expected gain for 'practice completed': +20 under 50%, +12 at 50-59%, none above."""
    if pct < 50:
        return settings.what_if.gain_under_50
    if pct < settings.strength.weakness_pct:
        return settings.what_if.gain_50_to_59
    return None


def what_if(P: float, topic_pcts: Dict[int, float], exam_weights: Dict[int, float], targets: Dict[int, float],
            rho: float) -> float:
    """Each target is capped at 100. Topics without a target are unchanged."""
    total = sum((min(100.0, targets[t]) - topic_pcts[t]) * exam_weights[t] for t in targets if t in topic_pcts)
    return P + rho * total


def subject_shifts(topics) -> Dict[int, float]:
    """subject_id -> sum of (measured reassessment % - topic % before) x exam_weight, from TopicSummary objects.
    Topics never reassessed contribute nothing."""
    out: Dict[int, float] = {}
    for t in topics:
        if t.reassessed_pct is None:
            continue
        out[t.subject_id] = out.get(t.subject_id, 0.0) + topic_shift(t.pct_regular, t.reassessed_pct, t.exam_weight)
    return out
