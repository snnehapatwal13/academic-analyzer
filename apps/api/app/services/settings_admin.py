"""Rules and settings of one school: thresholds, targets, and the readable version history.

Every change is saved as a NEW settings version (old versions are never edited). A version names who saved it and what it
changed; this module also works out the exact old -> new values by comparing a version with the one before it, so the
history can answer "who changed the weak threshold from 40% to 45%, and when?" without any extra storage.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings, _deep_merge, load_config, save_config
from app.models import AnalyticsConfig, Class, Enrolment, Student


class SettingsError(ValueError):
    """A validation failure; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


LABELS = {
    "bands.strong": "Strong from (%)", "bands.average": "Average from (%)", "bands.needs_improvement": "Needs improvement from (%) - below this is Weak",
    "priority.target": "School target (%)", "risk.low_min": "Low risk from predicted (%)", "risk.medium_min": "Medium risk from predicted (%)",
    "risk.pass_mark": "Pass mark (%)", "risk.student_target": "Target replacing the pass mark (%)",
    "recommendation.max_active_topics": "Most topics a student works on at once", "recommendation.cycle_days": "Days per recommendation cycle",
    "recommendation.exit_pct": "Topic leaves the loop at (%)", "recommendation.coverage_trigger": "Coverage warning below (%)",
    "prediction.w_h": "Weight of history", "prediction.w_r": "Weight of recent results",
}
# The thresholds screen edits exactly these.
EDITABLE = ["bands.strong", "bands.average", "bands.needs_improvement", "priority.target", "risk.low_min", "risk.medium_min", "risk.pass_mark",
            "recommendation.max_active_topics", "recommendation.cycle_days", "recommendation.exit_pct", "recommendation.coverage_trigger"]


def _get(d: dict, path: str):
    for k in path.split("."):
        d = d[k]
    return d


# ------------------------------------------------------------------ validate
def validate(s: Settings) -> List[str]:
    errs: List[str] = []
    pct = lambda name, v: errs.append("%s must be between 0 and 100." % name) if v is not None and not 0 <= v <= 100 else None  # noqa: E731
    for p in ("bands.strong", "bands.average", "bands.needs_improvement", "priority.target", "risk.low_min", "risk.medium_min", "risk.pass_mark",
              "risk.student_target", "recommendation.exit_pct", "recommendation.coverage_trigger"):
        pct(LABELS[p].split(" (")[0], _get(s.model_dump(), p))
    if not s.bands.strong > s.bands.average > s.bands.needs_improvement:
        errs.append("Bands must go Strong > Average > Needs improvement.")
    if not s.risk.low_min > s.risk.medium_min:
        errs.append("Low risk must start above Medium risk.")
    if abs(s.prediction.w_h + s.prediction.w_r - 1) > 1e-9:
        errs.append("w_H and w_R must add up to 1.")
    if not 1 <= s.recommendation.max_active_topics <= 20:
        errs.append("A student can work on between 1 and 20 topics at once.")
    if not 1 <= s.recommendation.cycle_days <= 90:
        errs.append("A recommendation cycle is between 1 and 90 days.")
    for sid, t in s.student_targets.items():
        if not 0 <= t <= 100:
            errs.append("A student target must be between 0 and 100.")
            break
    return errs


# ---------------------------------------------------------------------- diff
def diff(old: dict, new: dict, prefix: str = "") -> List[dict]:
    """Field-level changes between two settings dicts: [{path, label, old, new}]. Rules are compared one by one by id."""
    out: List[dict] = []
    for k in sorted(set(old) | set(new)):
        path = prefix + k
        a, b = old.get(k), new.get(k)
        if a == b:
            continue
        if k == "rules" and isinstance(a, list) and isinstance(b, list):
            ra, rb = {r["id"]: r for r in a}, {r["id"]: r for r in b}
            for rid in sorted(set(ra) | set(rb)):
                if rid not in ra:
                    out.append(dict(path="rules." + rid, label="Rule added: " + rb[rid]["condition"], old=None, new=rb[rid]["action"]))
                elif rid not in rb:
                    out.append(dict(path="rules." + rid, label="Rule deleted: " + ra[rid]["condition"], old=ra[rid]["action"], new=None))
                else:
                    for f in ("condition", "action", "load", "on"):
                        if ra[rid].get(f) != rb[rid].get(f):
                            out.append(dict(path="rules.%s.%s" % (rid, f), label="Rule '%s': %s" % (rb[rid]["condition"], f), old=ra[rid].get(f), new=rb[rid].get(f)))
        elif k == "student_targets":
            for sid in sorted(set(a or {}) | set(b or {}), key=str):
                if (a or {}).get(sid) != (b or {}).get(sid):
                    out.append(dict(path="student_targets." + sid, label="Target for student %s (%%)" % sid, old=(a or {}).get(sid), new=(b or {}).get(sid)))
        elif isinstance(a, dict) and isinstance(b, dict):
            out.extend(diff(a, b, path + "."))
        else:
            out.append(dict(path=path, label=LABELS.get(path, path), old=a, new=b))
    return out


def describe(changes: List[dict]) -> str:
    def v(x):
        return "none" if x is None else ("on" if x is True else "off" if x is False else ("%g" % x if isinstance(x, (int, float)) else str(x)))
    text = "; ".join("%s: %s -> %s" % (c["label"], v(c["old"]), v(c["new"])) for c in changes) or "No change"
    return text if len(text) <= 480 else text[:477] + "..."


# --------------------------------------------------------------------- apply
def apply_overrides(session: Session, school_id: int, overrides: dict, by: Optional[str]) -> Tuple[int, List[dict], bool]:
    """Merge partial settings onto the latest version, validate, and save a new version only if something changed.
    Returns (version, changes, saved)."""
    version, current = load_config(session, school_id)
    try:
        merged = Settings.model_validate(_deep_merge(current.model_dump(), overrides))
    except Exception as e:  # noqa: BLE001 - pydantic type errors
        raise SettingsError(422, "Those settings are not valid: %s" % str(e).splitlines()[0])
    errs = validate(merged)
    if errs:
        raise SettingsError(422, " ".join(errs))
    changes = diff(current.model_dump(), merged.model_dump())
    if not changes:
        return version, [], False
    return save_config(session, school_id, merged, describe(changes), by), changes, True


def current_values(session: Session, school_id: int) -> dict:
    version, s = load_config(session, school_id)
    d = s.model_dump()
    return dict(version=version, values={p: _get(d, p) for p in EDITABLE}, labels={p: LABELS[p] for p in EDITABLE},
                defaults={p: _get(Settings().model_dump(), p) for p in EDITABLE})


# ------------------------------------------------------------------- history
def history(session: Session, school_id: int, page: int, page_size: int) -> dict:
    load_config(session, school_id)                                       # makes sure version 1 exists
    rows = list(session.scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == school_id).order_by(AnalyticsConfig.version)))
    out = []
    for i, r in enumerate(rows):
        changes = diff(rows[i - 1].config, r.config) if i else []
        out.append(dict(version=r.version, saved=r.created_at.isoformat(), by=r.created_by or "system",
                        note=r.note or ("Initial settings" if r.version == 1 else "Settings changed"), changes=changes))
    out.reverse()                                                         # newest first
    return dict(items=out[(page - 1) * page_size: page * page_size], total=len(out), page=page, page_size=page_size)


# ------------------------------------------------------------------- targets
def targets(session: Session, school_id: int, class_id: int, q: Optional[str], page: int, page_size: int, only: Optional[set] = None) -> dict:
    c = session.get(Class, class_id)
    if c is None or c.school_id != school_id:
        raise SettingsError(404, "Class not found.")
    _, s = load_config(session, school_id)
    stmt = (select(Student).join(Enrolment, Enrolment.student_id == Student.student_id)
            .where(Student.school_id == school_id, Enrolment.class_id == class_id, Enrolment.status == "active"))
    if only is not None:                                  # a teacher: only the students they may see
        stmt = stmt.where(Student.student_id.in_(only)) if only else stmt.where(Student.student_id == -1)
    if q and q.strip():
        like = q.strip().lower()
        stmt = stmt.where(func.lower(Student.name).contains(like) | func.lower(func.coalesce(Student.admission_no, "")).contains(like))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.scalars(stmt.order_by(Student.name).limit(page_size).offset((page - 1) * page_size)).all()
    return dict(school_target=s.priority.target, total=total, page=page, page_size=page_size,
                items=[dict(student_id=r.student_id, name=r.name, admission_no=r.admission_no, target=s.student_targets.get(str(r.student_id))) for r in rows])
