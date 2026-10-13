"""Final-exam prediction (FR-10..FR-13): a transparent weighted rule, reported as a range with confidence and risk.

    P = w_H * H + w_R * R + clamp(slope, -5, +5)          H = weighted % over every assessment this year
    Range = P +/- h, h = 3 + residual SD (+2 if coverage < 70%, +2 if fewer than 4 assessments), capped at 10
    Untested topics are assumed at the recent average R, which keeps P neutral but widens the range via coverage.

The rule works from rounded features (H, R, slope to one decimal), exactly as the worked example in the PRD does.
Reassessment gains arrive as `shift` = sum of (new - old) x exam_weight over the measured topics.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence

from app.config import Settings
from app.engines.evidence import SubjectFeatures, TopicSummary
from app.engines.risk import LOW, escalate, risk_band
from app.engines.trend import round_half_up

CONF_RANK = {"Low": 0, "Moderate": 1, "High": 2}


@dataclass
class Prediction:
    P: float
    base: float
    shift: float
    trend_adj: float
    h_parts: List[tuple]
    h_raw: float
    h: int
    low: int
    high: int
    confidence: str
    confidence_why: str
    base_risk: str
    risk: str
    reasons: List[str]
    escalated: bool
    factors: List[str] = field(default_factory=list)

    def as_json(self) -> dict:
        return dict(P=self.P, base=self.base, shift=self.shift, trend_adjustment=self.trend_adj,
                    range_parts=[[n, round(v, 2)] for n, v in self.h_parts], h=self.h, confidence_reason=self.confidence_why,
                    base_risk=self.base_risk, escalation=self.reasons, factors=self.factors)


def _confidence(f: SubjectFeatures, s: Settings) -> tuple:
    p = s.prediction
    if f.n < p.low_conf_n or f.coverage < p.low_conf_coverage or f.residual_sd > p.low_conf_sd:
        why = [t for ok, t in ((f.n < p.low_conf_n, "n < %d" % p.low_conf_n), (f.coverage < p.low_conf_coverage, "coverage < %g%%" % p.low_conf_coverage),
                               (f.residual_sd > p.low_conf_sd, "residual SD > %g" % p.low_conf_sd)) if ok]
        return "Low", ", ".join(why)
    if f.n >= p.high_conf_n and f.coverage >= p.high_conf_coverage and f.residual_sd <= p.high_conf_sd:
        return "High", "n >= %d, coverage >= %g%%, residual SD <= %g" % (p.high_conf_n, p.high_conf_coverage, p.high_conf_sd)
    miss = []
    if f.n < p.high_conf_n:
        miss.append("n = %d (< %d)" % (f.n, p.high_conf_n))
    if f.coverage < p.high_conf_coverage:
        miss.append("coverage %d%% (< %g%%)" % (round_half_up(f.coverage), p.high_conf_coverage))
    if f.residual_sd > p.high_conf_sd:
        miss.append("residual SD %.1f (> %g)" % (f.residual_sd, p.high_conf_sd))
    return "Moderate", "Not High because " + ", ".join(miss)


def factors_for(f: SubjectFeatures, topics: Sequence[TopicSummary], names: Dict[int, str], s: Settings) -> List[str]:
    """The three largest contributions, as readable text."""
    out: List[str] = []
    top = max(f.recent, key=lambda p: p["weight"]) if f.recent else None
    if top:
        out.append("%s %d%% at weight %g %s the recent average" % (
            top["title"], round_half_up(top["pct"]), top["weight"], "lifts" if top["pct"] >= f.H else "pulls down"))
    thr, clamp = s.trend.slope_threshold, s.prediction.trend_clamp
    if f.slope >= thr:
        out.append("Steady improvement: %+.1f points per assessment%s" % (f.slope, ", capped at +%g" % clamp if f.slope > clamp else ""))
    elif f.slope <= -thr:
        out.append("Sliding trend: %.1f points per assessment%s" % (f.slope, ", capped at -%g" % clamp if f.slope < -clamp else ""))
    else:
        out.append("Flat trend: %+.1f points per assessment" % f.slope)
    ts = sorted(topics, key=lambda t: t.pct)
    if ts and ts[0].pct < s.strength.weakness_pct:
        out.append("Weak %s score: %d%% (exam weight %.2f)" % (names.get(ts[0].topic_id, "topic"), round_half_up(ts[0].pct), ts[0].exam_weight))
    elif f.coverage < s.prediction.low_coverage_pct:
        out.append("Coverage %d%%: untested topics are assumed at the recent average R" % round_half_up(f.coverage))
    elif ts:
        out.append("Strongest topic %s at %d%%" % (names.get(ts[-1].topic_id, "topic"), round_half_up(ts[-1].pct)))
    return out[:3]


def predict_subject(f: SubjectFeatures, s: Settings, shift: float = 0.0, target: Optional[float] = None,
                    topics: Sequence[TopicSummary] = (), names: Optional[Dict[int, str]] = None) -> Prediction:
    p, g = s.prediction, s
    adj = max(-p.trend_clamp, min(p.trend_clamp, f.slope))
    base = round_half_up(p.w_h * f.H + p.w_r * f.R + adj, 1)
    P = round_half_up(base + shift, 1)
    parts = [("Base", p.range_base), ("Residual SD", f.residual_sd)]
    if f.coverage < p.low_coverage_pct:
        parts.append(("Coverage below %g%%" % p.low_coverage_pct, p.low_coverage_add))
    if f.n < p.few_assessments:
        parts.append(("Fewer than %d assessments" % p.few_assessments, p.few_assessments_add))
    h_raw = min(p.range_cap, sum(v for _, v in parts))
    h = int(round_half_up(h_raw))
    low, high = max(0, int(round_half_up(P - h))), min(100, int(round_half_up(P + h)))
    conf, why = _confidence(f, s)
    base_risk = risk_band(P, s.risk)
    risk, reasons = escalate(base_risk, f.trend, conf, low, s.risk, target)
    factors = factors_for(f, topics, names or {}, s) if topics or f.recent else []
    return Prediction(P, base, shift, adj, parts, h_raw, h, low, high, conf, why, base_risk, risk, reasons,
                      risk != base_risk, factors)


@dataclass
class OverallPrediction:
    P: float
    low: int
    high: int
    confidence: str
    risk: str
    current: float


def overall_prediction(subjects: Dict[int, tuple], s: Settings) -> OverallPrediction:
    """subjects: subject_id -> (Prediction, final_max_marks, current_H_raw). Averaged by final-exam marks."""
    total = sum(m for _, m, _ in subjects.values())
    avg = lambda g: sum(g(pr, cur) * m for pr, m, cur in subjects.values()) / total
    P = round_half_up(avg(lambda pr, c: pr.P), 1)
    conf = min((pr.confidence for pr, _, _ in subjects.values()), key=lambda c: CONF_RANK[c])
    return OverallPrediction(P, int(round_half_up(avg(lambda pr, c: pr.low))), int(round_half_up(avg(lambda pr, c: pr.high))),
                             conf, risk_band(P, s.risk), avg(lambda pr, c: c))
