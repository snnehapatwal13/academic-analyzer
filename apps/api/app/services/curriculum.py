"""Subjects, domains and topics of one class, with exam weights.

Rules that protect the numbers and the history:
- The topic weights of a subject (active topics only) are shares of the final paper and must total 100%. Single edits may leave a
  subject incomplete while the admin is working (it is flagged); *saving the weights of a subject* refuses anything but 100%.
- A topic that has marks is never deleted. It can be archived: it leaves the weights and future mark entry, and keeps its history.
- A subject can only be deleted when nothing has been assessed in it.
- Changes that alter how results are computed (weights, archiving) save a new settings version naming who changed what.
"""
from __future__ import annotations

from typing import Dict, List, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Assessment, Class, Domain, SchoolSubject, Score, StudentRequest, Subject, TeacherAssignment, Topic
from app.services.setup import _bump, _own, SetupError

TOLERANCE = 0.0005                      # 0.05 of a percentage point


class CurriculumError(SetupError):
    """A rule or validation failure; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def _fail(status: int, message: str):
    raise CurriculumError(status, message)


def _find(session: Session, model, school_id: int, pk: int, what: str):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        _fail(404, "%s not found." % what)
    return obj


# ------------------------------------------------------------------ reading
def weight_total(session: Session, school_id: int, subject_id: int) -> float:
    return float(session.scalar(select(func.coalesce(func.sum(Topic.exam_weight), 0.0)).join(Domain, Domain.domain_id == Topic.domain_id)
                                .where(Topic.school_id == school_id, Domain.subject_id == subject_id, Topic.is_active.is_(True))))


def tree(session: Session, school_id: int, class_id: int, include_archived: bool = False) -> List[dict]:
    _find(session, Class, school_id, class_id, "Class")
    with_marks = set(session.scalars(select(Score.topic_id).where(Score.school_id == school_id, Score.topic_id.is_not(None)).distinct()))
    out = []
    for s in session.scalars(select(Subject).where(Subject.school_id == school_id, Subject.class_id == class_id).order_by(Subject.subject_id)):
        doms, total, n_topics = [], 0.0, 0
        for d in session.scalars(select(Domain).where(Domain.subject_id == s.subject_id).order_by(Domain.display_order, Domain.domain_id)):
            topics = []
            for t in session.scalars(select(Topic).where(Topic.domain_id == d.domain_id).order_by(Topic.topic_id)):
                if t.is_active:
                    total += t.exam_weight
                    n_topics += 1
                elif not include_archived:
                    continue
                topics.append(dict(id=t.topic_id, name=t.name, exam_weight=t.exam_weight, is_active=t.is_active, has_marks=t.topic_id in with_marks))
            doms.append(dict(id=d.domain_id, name=d.name, topics=topics))
        ok = n_topics > 0 and abs(total - 1.0) <= TOLERANCE
        out.append(dict(id=s.subject_id, name=s.name, final_max_marks=s.final_max_marks, domains=doms, topics=n_topics,
                        weight_total=round(total, 4), weights_ok=ok,
                        problem=None if ok else ("Add topics and give them exam weights." if n_topics == 0 else
                                                 "Topic weights add up to %.1f%%, not 100%%." % (total * 100))))
    return out


# ----------------------------------------------------------------- subjects
def add_subject(session: Session, school_id: int, class_id: int, name: str, final_max_marks: float) -> Subject:
    c = _find(session, Class, school_id, class_id, "Class")
    name = name.strip()
    if not name:
        _fail(422, "A subject name is required.")
    if not final_max_marks > 0:
        _fail(422, "Final exam marks must be above 0.")
    if session.scalar(select(Subject).where(Subject.class_id == class_id, func.lower(Subject.name) == name.lower())):
        _fail(409, "%s already exists in Class %d." % (name, c.grade))
    s = Subject(school_id=school_id, class_id=class_id, name=name, final_max_marks=final_max_marks)
    session.add(s)
    session.flush()
    return s


def update_subject(session: Session, school_id: int, subject_id: int, name: Optional[str], final_max_marks: Optional[float]) -> Subject:
    s = _find(session, Subject, school_id, subject_id, "Subject")
    if name is not None and name.strip() != s.name:
        name = name.strip()
        if not name:
            _fail(422, "A subject name is required.")
        if session.scalar(select(Subject).where(Subject.class_id == s.class_id, func.lower(Subject.name) == name.lower(), Subject.subject_id != subject_id)):
            _fail(409, "%s already exists in this class." % name)
        s.name = name
    if final_max_marks is not None:
        if not final_max_marks > 0:
            _fail(422, "Final exam marks must be above 0.")
        s.final_max_marks = final_max_marks
    session.flush()
    return s


def delete_subject(session: Session, school_id: int, subject_id: int) -> None:
    s = _find(session, Subject, school_id, subject_id, "Subject")
    if session.scalar(select(func.count()).select_from(Assessment).where(Assessment.subject_id == subject_id)):
        _fail(409, "%s has assessments, so it cannot be deleted." % s.name)
    domain_ids = list(session.scalars(select(Domain.domain_id).where(Domain.subject_id == subject_id)))
    if domain_ids:
        topic_ids = list(session.scalars(select(Topic.topic_id).where(Topic.domain_id.in_(domain_ids))))
        if topic_ids:
            if session.scalar(select(func.count()).select_from(Score).where(Score.topic_id.in_(topic_ids))):
                _fail(409, "%s has marks, so it cannot be deleted." % s.name)
            session.query(StudentRequest).filter(StudentRequest.topic_id.in_(topic_ids)).delete(synchronize_session=False)
            session.query(Topic).filter(Topic.topic_id.in_(topic_ids)).delete(synchronize_session=False)
        session.query(Domain).filter(Domain.domain_id.in_(domain_ids)).delete(synchronize_session=False)
    session.query(TeacherAssignment).filter(TeacherAssignment.subject_id == subject_id).delete(synchronize_session=False)
    session.delete(s)


# ------------------------------------------------------- domains and topics
def rename_domain(session: Session, school_id: int, domain_id: int, name: str) -> Domain:
    d = _find(session, Domain, school_id, domain_id, "Domain")
    name = name.strip()
    if not name:
        _fail(422, "A domain name is required.")
    if session.scalar(select(Domain).where(Domain.subject_id == d.subject_id, func.lower(Domain.name) == name.lower(), Domain.domain_id != domain_id)):
        _fail(409, "%s already exists in this subject." % name)
    d.name = name
    session.flush()
    return d


def rename_topic(session: Session, school_id: int, topic_id: int, name: str) -> Topic:
    t = _find(session, Topic, school_id, topic_id, "Topic")
    name = name.strip()
    if not name:
        _fail(422, "A topic name is required.")
    d = session.get(Domain, t.domain_id)
    clash = session.scalar(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id)
                           .where(Domain.subject_id == d.subject_id, func.lower(Topic.name) == name.lower(), Topic.topic_id != topic_id))
    if clash:
        _fail(409, "%s already exists in this subject." % name)
    t.name = name
    session.flush()
    return t


def set_topic_active(session: Session, school_id: int, topic_id: int, active: bool, by: Optional[str]) -> Topic:
    """Archive (or restore) a topic. Archiving takes its weight out of the subject's total, so it is saved as a settings version."""
    t = _find(session, Topic, school_id, topic_id, "Topic")
    if t.is_active == active:
        return t
    t.is_active = active
    session.flush()
    _bump(session, school_id, "%s topic %s" % ("Restored" if active else "Archived", t.name), by)
    return t


def save_subject_weights(session: Session, school_id: int, subject_id: int, weights: Dict[int, float], by: Optional[str]) -> dict:
    """Replace the exam weights of ALL active topics of a subject at once. The request must name every active topic and total 100%."""
    s = _find(session, Subject, school_id, subject_id, "Subject")
    topics = list(session.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id)
                                  .where(Topic.school_id == school_id, Domain.subject_id == subject_id, Topic.is_active.is_(True))))
    ids = {t.topic_id for t in topics}
    if set(weights) != ids:
        _fail(422, "Send a weight for every active topic of %s (and only those)." % s.name)
    if any(not 0 <= w <= 1 for w in weights.values()):
        _fail(422, "Each weight must be between 0% and 100%.")
    total = sum(weights.values())
    if abs(total - 1.0) > TOLERANCE:
        _fail(422, "The weights add up to %.1f%%. They must add up to exactly 100%%." % (total * 100))
    changes = ["%s %g%%->%g%%" % (t.name, round(t.exam_weight * 100, 2), round(weights[t.topic_id] * 100, 2))
               for t in topics if abs(t.exam_weight - weights[t.topic_id]) > 1e-9]
    for t in topics:
        t.exam_weight = weights[t.topic_id]
    session.flush()
    version = None
    if changes:
        note = "%s exam weights: %s" % (s.name, "; ".join(changes))
        version = _bump(session, school_id, note if len(note) <= 480 else note[:477] + "...", by)
    return dict(subject_id=subject_id, changed=len(changes), version=version)


COMMON_SUBJECTS = ["English", "Mathematics", "Science", "Social Science", "Hindi", "Computer Science",
                   "Physics", "Chemistry", "Biology", "History", "Geography", "Economics",
                   "Physical Education", "Art", "Environmental Studies", "General Knowledge"]


def subject_list(session: Session, school_id: int) -> List[dict]:
    """The ready-made subjects for a school: the built-in ones, then the school's own additions."""
    mine = list(session.scalars(select(SchoolSubject).where(SchoolSubject.school_id == school_id).order_by(SchoolSubject.name)))
    return [dict(name=n, custom=False, id=None) for n in COMMON_SUBJECTS] + [dict(name=x.name, custom=True, id=x.school_subject_id) for x in mine]


def add_school_subject(session: Session, school_id: int, name: str) -> SchoolSubject:
    name = " ".join((name or "").split())
    if not name:
        _fail(422, "Type the subject's name.")
    if len(name) > 100:
        _fail(422, "The subject's name is too long (100 characters at most).")
    if name.lower() in {x["name"].lower() for x in subject_list(session, school_id)}:
        _fail(409, "%s is already in the list." % name)
    row = SchoolSubject(school_id=school_id, name=name)
    session.add(row)
    session.flush()
    return row


def delete_school_subject(session: Session, school_id: int, subject_id: int) -> None:
    row = session.get(SchoolSubject, subject_id)
    if row is None or row.school_id != school_id:
        _fail(404, "Subject not found.")
    session.delete(row)


def add_common_subjects(session: Session, school_id: int, class_id: int, names: Optional[List[str]] = None) -> dict:
    """Adds the ready-made subjects a class does not have yet; existing ones are left alone."""
    allowed = [x["name"] for x in subject_list(session, school_id)]
    added, skipped = [], []
    for n in (names if names else COMMON_SUBJECTS):
        if n not in allowed:
            _fail(422, "%s is not one of the ready-made subjects." % n)
        try:
            add_subject(session, school_id, class_id, n, 100)
            added.append(n)
        except CurriculumError as e:  # already there
            if getattr(e, "status", None) == 409:
                skipped.append(n)
            else:
                raise
    return dict(added=added, skipped=skipped)
