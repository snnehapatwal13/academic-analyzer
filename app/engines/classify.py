"""Band classification (FR-06) and the provisional rule (FR-07). Thresholds come from Settings."""
from __future__ import annotations

from app.config import Bands

STRONG, AVERAGE, NEEDS_IMPROVEMENT, WEAK = "Strong", "Average", "Needs improvement", "Weak"
BANDS_ORDER = [STRONG, AVERAGE, NEEDS_IMPROVEMENT, WEAK]


def band_for(pct: float, bands: Bands) -> str:
    """Strong >= 80, Average 60-79.x, Needs improvement 40-59.x, Weak below 40 (defaults)."""
    if pct >= bands.strong:
        return STRONG
    if pct >= bands.average:
        return AVERAGE
    if pct >= bands.needs_improvement:
        return NEEDS_IMPROVEMENT
    return WEAK


def is_provisional(n_assessments: int, min_assessments: int) -> bool:
    """A label rests on evidence only once it has at least `min_assessments` assessments."""
    return n_assessments < min_assessments
