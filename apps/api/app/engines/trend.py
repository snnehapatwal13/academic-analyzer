"""Trend engine (FR-08): least-squares slope, residual SD and a six-way label per series.

A series is a list of percentages in date order. Labels are checked top to bottom, first match wins:
Insufficient data -> Consistently strong -> Consistently weak -> Fluctuating -> Improving -> Declining -> Stable.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

from app.config import TrendRules

INSUFFICIENT, CONSISTENTLY_STRONG, CONSISTENTLY_WEAK = "Insufficient data", "Consistently strong", "Consistently weak"
FLUCTUATING, IMPROVING, DECLINING, STABLE = "Fluctuating", "Improving", "Declining", "Stable"


def round_half_up(x: float, ndigits: int = 0) -> float:
    """Round like JavaScript's Math.round (halves go up), not Python's banker's rounding."""
    f = 10 ** ndigits
    return math.floor(x * f + 0.5) / f


@dataclass
class Fit:
    slope: float       # percentage points per assessment
    residual_sd: float  # scatter around the line (population SD)
    mean: float
    intercept: float


def fit_line(ys: Sequence[float]) -> Fit:
    n = len(ys)
    if n == 0:
        return Fit(0.0, 0.0, 0.0, 0.0)
    xbar, mean = (n - 1) / 2, sum(ys) / n
    sxy = sum((x - xbar) * (y - mean) for x, y in enumerate(ys))
    sxx = sum((x - xbar) ** 2 for x in range(n))
    slope = sxy / sxx if sxx else 0.0
    ss = sum((y - (mean + slope * (x - xbar))) ** 2 for x, y in enumerate(ys))
    return Fit(slope, math.sqrt(ss / n), mean, mean - slope * xbar)


def trend_label(ys: Sequence[float], rules: TrendRules) -> str:
    if len(ys) < rules.min_assessments:
        return INSUFFICIENT
    f = fit_line(ys)
    if f.mean >= rules.strong_mean and all(v >= rules.strong_min for v in ys):
        return CONSISTENTLY_STRONG
    if f.mean < rules.weak_mean and all(v < rules.weak_max for v in ys):
        return CONSISTENTLY_WEAK
    if f.residual_sd >= rules.fluctuating_sd:
        return FLUCTUATING
    if f.slope >= rules.slope_threshold:
        return IMPROVING
    if f.slope <= -rules.slope_threshold:
        return DECLINING
    return STABLE


def trend_factor(label: str, rules: TrendRules) -> float:
    """Multiplier in the priority score: Declining 1.25, Stable or Fluctuating 1.0, Improving 0.8."""
    if label == DECLINING:
        return rules.factor_declining
    if label == IMPROVING:
        return rules.factor_improving
    return rules.factor_flat
