"""Risk classification (FR-11, FR-12). Risk starts from the predicted midpoint and is only ever raised."""
from __future__ import annotations

from typing import List, Optional, Tuple

from app.config import RiskRules

LOW, MEDIUM, HIGH = "Low", "Medium", "High"
RISK_ORDER = {HIGH: 0, MEDIUM: 1, LOW: 2}


def risk_band(p: float, rules: RiskRules) -> str:
    """Low at 75+, Medium 55-74, High below 55 (defaults)."""
    return LOW if p >= rules.low_min else MEDIUM if p >= rules.medium_min else HIGH


def raise_one_level(r: str) -> str:
    return MEDIUM if r == LOW else HIGH


def escalate(base: str, trend: str, confidence: str, low_end: float, rules: RiskRules,
             target: Optional[float] = None) -> Tuple[str, List[str]]:
    """Raise one level, once, when the trend is Declining, confidence is Low, or the low end of the range is below
    the pass mark (or below the student's own target, which replaces the pass-mark rule). Never lowers."""
    floor = target if target is not None else (rules.student_target if rules.student_target is not None else rules.pass_mark)
    reasons: List[str] = []
    if trend == "Declining":
        reasons.append("trend is Declining")
    if confidence == "Low":
        reasons.append("confidence is Low")
    if low_end < floor:
        reasons.append("low end %d is below the %s %g" % (low_end, "student target" if target is not None else "pass mark", floor))
    if reasons and base != HIGH:
        return raise_one_level(base), reasons
    return base, reasons
