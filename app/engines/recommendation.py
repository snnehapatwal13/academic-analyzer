"""Rule-based recommendations (FR-14). Rules, not AI: each priority topic maps to one action from a school-editable table.

At most three priority topics are active per student at a time, on a default two-week cycle; every action ends in
a reassessment that updates the prediction.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence

from app.config import Settings
from app.engines.evidence import SubjectFeatures, TopicSummary
from app.engines.priority import PriorityArea


@dataclass
class Rule:
    id: str
    condition: str
    action: str
    load: str
    on: bool = True
    custom: bool = False          # custom rules are notes for teachers; the engine never applies them on its own


def rules_from_settings(settings: Settings) -> List[Rule]:
    return [Rule(r.id, r.condition, r.action, r.load, r.on, r.custom) for r in settings.rules]


def default_rules() -> List[Rule]:
    return rules_from_settings(Settings())


def rule_by_id(rules: Sequence[Rule], rid: str) -> Rule:
    return next(r for r in rules if r.id == rid)


def topic_rule(pct: float, rules: Sequence[Rule], settings: Settings) -> Rule:
    """Weak (< 40%) gets the re-teach rule, everything else a weakness reaches (40-59%) the targeted-practice rule."""
    return rule_by_id(rules, "weak" if pct < settings.bands.needs_improvement else "ni")


@dataclass
class TopicRecommendation:
    topic_id: int
    subject_id: int
    pct: float
    priority_score: float
    rank: int
    rule: Rule


@dataclass
class ExtraRecommendation:
    kind: str                     # 'subject' | 'coverage' | 'topic-fluct'
    subject_id: int
    rule: Rule
    why: str
    topic_ids: List[int] = field(default_factory=list)


@dataclass
class Recommendations:
    topics: List[TopicRecommendation]
    extras: List[ExtraRecommendation]
    blocked_by_limit: bool


def recommend(priorities: Sequence[PriorityArea], topics: Dict[int, TopicSummary],
              features: Dict[int, SubjectFeatures], topic_labels: Dict[int, str], untested: Dict[int, List[tuple]],
              rules: Sequence[Rule], active_topic_ids: Sequence[int], settings: Settings) -> Recommendations:
    """priorities: ranked weaknesses. features: per-subject features. untested: subject_id -> [(topic_id, exam_weight)].
    active_topic_ids: topics already being practised (assigned, in progress or completed)."""
    active = set(active_topic_ids)
    pending = [p for p in priorities if p.topic_id not in active and topic_rule(p.pct, rules, settings).on]
    slots = max(0, settings.recommendation.max_active_topics - len(active))
    chosen = [TopicRecommendation(p.topic_id, p.subject_id, p.pct, p.score, p.rank, topic_rule(p.pct, rules, settings))
              for p in pending[:slots]]
    extras: List[ExtraRecommendation] = []
    for sid, f in features.items():
        if f.trend == "Declining" and rule_by_id(rules, "decl").on:
            extras.append(ExtraRecommendation("subject", sid, rule_by_id(rules, "decl"), "Subject trend Declining"))
        if f.coverage < settings.prediction.low_coverage_pct and rule_by_id(rules, "cov").on:
            ids = [t for t, _ in sorted(untested.get(sid, []), key=lambda x: -x[1])]
            extras.append(ExtraRecommendation("coverage", sid, rule_by_id(rules, "cov"), "Coverage %d%%" % round(f.coverage), ids))
    if rule_by_id(rules, "fluct").on:
        for tid, t in topics.items():
            if topic_labels.get(tid) == "Average area" and t.trend == "Fluctuating":
                extras.append(ExtraRecommendation("topic-fluct", t.subject_id, rule_by_id(rules, "fluct"), "Average but Fluctuating", [tid]))
    return Recommendations(chosen, extras, len(pending) > slots)
