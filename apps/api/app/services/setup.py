"""Setup operations behind the Setup pages: academic structure, assessments, assessment types, recommendation rules,
student targets. Every rule that protects history lives here, so the API and any future caller share it.

Anything that changes how results are computed (type weights, rules, targets, exam weights) saves a NEW config version
with a note, so every stored result still names the rules that made it.
"""
from __future__ import annotations

from datetime import date
from typing import List, Optional, Sequence, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import RuleConfig, load_config, save_config
from app.engines.evidence import REASSESSMENT
from app.models import (Assessment, AssessmentType, Domain, Score, StudentRequest, Subject, Topic)


class SetupError(ValueError):
    """A history-protecting rule or a validation rule; the message is safe to show to the user."""


def _own(session: Session, model, school_id: int, pk: int):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        raise SetupError("%s %s not found" % (model.__name__, pk))
    return obj


def _bump(session: Session, school_id: int, note: str, by: Optional[str]) -> int:
    _, settings = load_config(session, school_id)
    return save_config(session, school_id, settings, note, by)


# ------------------------------------------------------------------ structure
def subject_weight_sum(session: Session, school_id: int, subject_id: int) -> float:
    return float(session.scalar(select(func.coalesce(func.sum(Topic.exam_weight), 0.0)).join(Domain, Domain.domain_id == Topic.domain_id)
                                .where(Topic.school_id == school_id, Domain.subject_id == subject_id)))


def add_domain(session: Session, school_id: int, subject_id: int, name: str) -> Domain:
    name = name.strip()
    sub = _own(session, Subject, school_id, subject_id)
    if not name:
        raise SetupError("A domain name is required")
    if session.scalar(select(Domain).where(Domain.school_id == school_id, Domain.subject_id == sub.subject_id, func.lower(Domain.name) == name.lower())):
        raise SetupError("%s already exists in %s" % (name, sub.name))
    order = int(session.scalar(select(func.coalesce(func.max(Domain.display_order), -1)).where(Domain.subject_id == sub.subject_id))) + 1
    d = Domain(school_id=school_id, subject_id=sub.subject_id, name=name, display_order=order)
    session.add(d)
    session.flush()
    return d


def delete_domain(session: Session, school_id: int, domain_id: int) -> None:
    d = _own(session, Domain, school_id, domain_id)
    if session.scalar(select(func.count()).select_from(Topic).where(Topic.domain_id == d.domain_id)):
        raise SetupError("Remove the topics in %s first" % d.name)
    session.delete(d)


def add_topic(session: Session, school_id: int, domain_id: int, name: str, exam_weight: float) -> Topic:
    name = name.strip()
    d = _own(session, Domain, school_id, domain_id)
    if not name:
        raise SetupError("A topic name is required")
    if not 0 <= exam_weight <= 1:
        raise SetupError("Exam weight must be between 0 and 1")
    clash = session.scalar(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id)
                           .where(Topic.school_id == school_id, Domain.subject_id == d.subject_id, func.lower(Topic.name) == name.lower()))
    if clash:
        raise SetupError("%s already exists in this subject" % name)
    t = Topic(school_id=school_id, domain_id=d.domain_id, name=name, exam_weight=exam_weight)
    session.add(t)
    session.flush()
    return t


def update_topic_weight(session: Session, school_id: int, topic_id: int, exam_weight: float, by: Optional[str] = None) -> Topic:
    t = _own(session, Topic, school_id, topic_id)
    if not 0 <= exam_weight <= 1:
        raise SetupError("Exam weight must be between 0 and 1")
    old, t.exam_weight = t.exam_weight, exam_weight
    _bump(session, school_id, "Exam weight of %s %.2f -> %.2f" % (t.name, old, exam_weight), by)
    return t


def delete_topic(session: Session, school_id: int, topic_id: int) -> None:
    t = _own(session, Topic, school_id, topic_id)
    if session.scalar(select(func.count()).select_from(Score).where(Score.topic_id == t.topic_id)):
        raise SetupError("%s already has marks, so it cannot be deleted. Its history must stay replayable." % t.name)
    session.query(StudentRequest).filter(StudentRequest.topic_id == t.topic_id).delete()
    session.delete(t)


# ----------------------------------------------------------- assessment types
def type_in_use(session: Session, school_id: int, type_id: int) -> bool:
    return bool(session.scalar(select(func.count()).select_from(Assessment).where(Assessment.school_id == school_id, Assessment.type_id == type_id)))


def add_type(session: Session, school_id: int, name: str, weight: float, by: Optional[str] = None) -> AssessmentType:
    name = name.strip()
    if not name:
        raise SetupError("A name is required")
    if not weight > 0:
        raise SetupError("The weight must be above 0")
    if session.scalar(select(AssessmentType).where(AssessmentType.school_id == school_id, func.lower(AssessmentType.name) == name.lower())):
        raise SetupError("A type named %s already exists" % name)
    t = AssessmentType(school_id=school_id, name=name, weight=weight, is_final=False)
    session.add(t)
    session.flush()
    _bump(session, school_id, "Added type %s, weight %g" % (name, weight), by)
    return t


def update_type(session: Session, school_id: int, type_id: int, name: Optional[str], weight: Optional[float], by: Optional[str] = None) -> AssessmentType:
    t = _own(session, AssessmentType, school_id, type_id)
    if t.is_final:
        raise SetupError("The final exam type is the prediction target and cannot be edited")
    notes = []
    if name is not None and name.strip() != t.name:
        if t.name == REASSESSMENT:
            raise SetupError("The Reassessment type is used by the loop and cannot be renamed")
        if session.scalar(select(AssessmentType).where(AssessmentType.school_id == school_id, func.lower(AssessmentType.name) == name.strip().lower(), AssessmentType.type_id != type_id)):
            raise SetupError("A type named %s already exists" % name.strip())
        notes.append("Renamed %s to %s" % (t.name, name.strip()))
        t.name = name.strip()
    if weight is not None and weight != t.weight:
        if not weight > 0:
            raise SetupError("The weight must be above 0")
        notes.append("%s weight %g -> %g" % (t.name, t.weight, weight))
        t.weight = weight
    if notes:
        _bump(session, school_id, "; ".join(notes), by)
    return t


def delete_type(session: Session, school_id: int, type_id: int, by: Optional[str] = None) -> None:
    t = _own(session, AssessmentType, school_id, type_id)
    if t.is_final or t.name == REASSESSMENT:
        raise SetupError("%s is used by the prediction loop and cannot be deleted" % t.name)
    if type_in_use(session, school_id, type_id):
        raise SetupError("%s is used by assessments, so it cannot be deleted. Past results must stay replayable." % t.name)
    session.delete(t)
    _bump(session, school_id, "Deleted type %s" % t.name, by)


# ---------------------------------------------------------------- assessments
def _validate_plan(session: Session, school_id: int, subject_id: int, max_marks: float, topics: Sequence[Tuple[int, float]]) -> List[list]:
    if not topics:
        raise SetupError("Tag at least one topic")
    ids = [t for t, _ in topics]
    if len(set(ids)) != len(ids):
        raise SetupError("Each topic can appear once")
    valid = {t for t in session.scalars(select(Topic.topic_id).join(Domain, Domain.domain_id == Topic.domain_id)
                                        .where(Topic.school_id == school_id, Domain.subject_id == subject_id))}
    if any(t not in valid for t in ids):
        raise SetupError("A tagged topic does not belong to this subject")
    if any(not m > 0 for _, m in topics):
        raise SetupError("Give every tagged topic its marks")
    if not max_marks > 0 or abs(sum(m for _, m in topics) - max_marks) > 1e-9:
        raise SetupError("Marks per topic add up to %g, not %g" % (sum(m for _, m in topics), max_marks))
    return [[int(t), float(m)] for t, m in topics]


def create_planned(session: Session, school_id: int, subject_id: int, type_id: int, title: str, on: date, max_marks: float,
                   topics: Sequence[Tuple[int, float]]) -> Assessment:
    sub = _own(session, Subject, school_id, subject_id)
    typ = _own(session, AssessmentType, school_id, type_id)
    if typ.is_final:
        raise SetupError("The final exam is created by the ERP sync")
    if not title.strip():
        raise SetupError("A title is required")
    plan = _validate_plan(session, school_id, subject_id, max_marks, topics)
    a = Assessment(school_id=school_id, class_id=sub.class_id, subject_id=subject_id, type_id=type_id, title=title.strip(), date=on,
                   max_marks=max_marks, erp_exam_ref=None, plan=plan, status="draft")
    session.add(a)
    session.flush()
    return a


def _planned(session: Session, school_id: int, assessment_id: int) -> Assessment:
    a = _own(session, Assessment, school_id, assessment_id)
    if a.erp_exam_ref is not None or session.scalar(select(func.count()).select_from(Score).where(Score.assessment_id == a.assessment_id)):
        raise SetupError("Marks for this assessment come from the ERP, so it is read-only here")
    return a


def update_planned(session: Session, school_id: int, assessment_id: int, title: Optional[str], on: Optional[date], type_id: Optional[int]) -> Assessment:
    a = _planned(session, school_id, assessment_id)
    if title is not None:
        if not title.strip():
            raise SetupError("A title is required")
        a.title = title.strip()
    if on is not None:
        a.date = on
    if type_id is not None:
        if _own(session, AssessmentType, school_id, type_id).is_final:
            raise SetupError("The final exam is created by the ERP sync")
        a.type_id = type_id
    return a


def delete_planned(session: Session, school_id: int, assessment_id: int) -> None:
    from app.models import Intervention
    from app.services.sheets import delete_for_assessment
    a = _planned(session, school_id, assessment_id)
    if a.for_student_id or session.scalar(select(func.count()).select_from(Intervention).where(Intervention.reassessment_id == a.assessment_id)):
        raise SetupError("This reassessment belongs to a practice cycle, so it cannot be deleted.")
    delete_for_assessment(session, a.assessment_id)       # marks typed into the draft grid go with it
    session.delete(a)


# --------------------------------------------------------------------- rules
def save_rules(session: Session, school_id: int, rules: List[RuleConfig], note: str, by: Optional[str] = None) -> int:
    _, settings = load_config(session, school_id)
    settings.rules = rules
    return save_config(session, school_id, settings, note, by)


def set_student_target(session: Session, school_id: int, student_id: int, target: Optional[float], by: Optional[str] = None) -> int:
    from app.models import Student
    s = _own(session, Student, school_id, student_id)
    if target is not None and not 0 <= target <= 100:
        raise SetupError("A target must be between 0 and 100")
    _, settings = load_config(session, school_id)
    if target is None:
        settings.student_targets.pop(str(student_id), None)
    else:
        settings.student_targets[str(student_id)] = float(target)
    return save_config(session, school_id, settings, "Target for %s: %s" % (s.name, "cleared" if target is None else "%g%%" % target), by)
