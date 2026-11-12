"""Assessments a school creates itself (as opposed to ones synced from an ERP): create, tag topics with marks, edit while draft, delete while draft.

An assessment is a DRAFT until it is published (M4 step 3). Drafts never reach the analytics because only `score` rows do.
Rules: the topics belong to the subject and are active; each gets marks above zero; the marks add up exactly to the assessment's maximum;
the final exam and the improvement loop's reassessments are created elsewhere; a teacher may only create for a class, section and subject
they are assigned to.
"""
from __future__ import annotations

from datetime import date as Date
from typing import List, Optional, Sequence, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import Ctx
from app.engines.evidence import REASSESSMENT
from app.models import Assessment, AssessmentType, Class, Domain, Enrolment, Intervention, Section, Student, Subject, Topic
from app.scope import can_mark, class_ids, overlaps

TOL = 1e-6


class MarksError(ValueError):
    """A validation or permission rule; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _own(session: Session, model, school_id: int, pk: int, what: str):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        raise MarksError(404, "%s not found." % what)
    return obj


# ---------------------------------------------------------------- helpers
def normalise_sections(session: Session, class_id: int, sections: Optional[Sequence[str]], grade: int) -> Optional[List[str]]:
    """The stored spelling of each section, or None when the assessment is for the whole class. Unknown sections are refused."""
    wanted = [x.strip() for x in (sections or []) if x and x.strip()]
    if not wanted:
        return None
    have = {s.name.lower(): s.name for s in session.scalars(select(Section).where(Section.class_id == class_id))}
    out: List[str] = []
    for w in wanted:
        if w.lower() not in have:
            raise MarksError(422, "Section %s does not exist in Class %d." % (w, grade))
        if have[w.lower()] not in out:
            out.append(have[w.lower()])
    return sorted(out)


def validate_plan(session: Session, school_id: int, subject_id: int, max_marks: float, topics: Sequence[Tuple[int, float]]) -> List[list]:
    if not max_marks > 0:
        raise MarksError(422, "Maximum marks must be above 0.")
    if not topics:
        raise MarksError(422, "Tag at least one topic.")
    ids = [t for t, _ in topics]
    if len(set(ids)) != len(ids):
        raise MarksError(422, "Each topic can be tagged once.")
    rows = {t.topic_id: t for t in session.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id)
                                                   .where(Topic.school_id == school_id, Domain.subject_id == subject_id))}
    for tid in ids:
        t = rows.get(tid)
        if t is None:
            raise MarksError(422, "A tagged topic does not belong to this subject.")
        if not t.is_active:
            raise MarksError(422, "%s is archived, so it cannot be tagged on a new assessment." % t.name)
    if any(not m > 0 for _, m in topics):
        raise MarksError(422, "Give every tagged topic its marks (above 0).")
    total = sum(m for _, m in topics)
    if abs(total - max_marks) > TOL:
        raise MarksError(422, "The topic marks add up to %g, not %g." % (round(total, 6), max_marks))
    return [[int(t), float(m)] for t, m in topics]


def _check_type(session: Session, school_id: int, type_id: int) -> AssessmentType:
    t = _own(session, AssessmentType, school_id, type_id, "Assessment type")
    if t.is_final:
        raise MarksError(422, "The final exam is created by the ERP sync, not here.")
    if t.name == REASSESSMENT:
        raise MarksError(422, "Reassessments are created by the improvement loop.")
    return t


def _students_for(session: Session, school_id: int, class_id: int, sections: Optional[List[str]], for_student_id: Optional[int] = None) -> int:
    stmt = select(func.count()).select_from(Enrolment).where(Enrolment.school_id == school_id, Enrolment.class_id == class_id, Enrolment.status == "active")
    if for_student_id:
        stmt = stmt.where(Enrolment.student_id == for_student_id)
    if sections:
        stmt = stmt.where(func.lower(func.coalesce(Enrolment.section, "")).in_([x.lower() for x in sections]))
    return session.scalar(stmt)


def to_json(session: Session, ctx: Ctx, a: Assessment, cls: Class, subject: Subject, typ: AssessmentType, names: Optional[dict] = None) -> dict:
    names = names if names is not None else {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == a.school_id))}
    topics = [dict(topic_id=t, name=names.get(t, "?"), marks=m) for t, m in (a.plan or [])]
    return dict(id=a.assessment_id, title=a.title, date=a.date.isoformat(), class_id=cls.class_id, grade=cls.grade, academic_year=cls.academic_year,
                subject_id=subject.subject_id, subject=subject.name, type_id=typ.type_id, type=typ.name, max_marks=a.max_marks, sections=a.sections,
                status=a.status, source="erp" if a.erp_exam_ref else "school", topics=topics, created_by=a.created_by,
                published_at=a.published_at.isoformat() if a.published_at else None, students=_students_for(session, a.school_id, a.class_id, a.sections, a.for_student_id),
                for_student_id=a.for_student_id, for_student=session.get(Student, a.for_student_id).name if a.for_student_id else None,
                editable=a.status == "draft" and not a.erp_exam_ref and can_mark(session, ctx, a.class_id, a.subject_id, a.sections))


def _load(session: Session, ctx: Ctx, assessment_id: int) -> Tuple[Assessment, Class, Subject, AssessmentType]:
    a = _own(session, Assessment, ctx.school_id, assessment_id, "Assessment")
    cls, sub, typ = session.get(Class, a.class_id), session.get(Subject, a.subject_id), session.get(AssessmentType, a.type_id)
    if not overlaps(session, ctx, a.class_id, a.subject_id, a.sections):
        raise MarksError(403, "This assessment is not for one of your classes, sections or subjects.")
    return a, cls, sub, typ


# --------------------------------------------------------------------- crud
def get_assessment(session: Session, ctx: Ctx, assessment_id: int) -> dict:
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    return to_json(session, ctx, a, cls, sub, typ)


def list_assessments(session: Session, ctx: Ctx, class_id: Optional[int], subject_id: Optional[int], status: Optional[str], q: Optional[str],
                     page: int, page_size: int) -> dict:
    stmt = (select(Assessment, Class, Subject, AssessmentType).join(Class, Class.class_id == Assessment.class_id).join(Subject, Subject.subject_id == Assessment.subject_id)
            .join(AssessmentType, AssessmentType.type_id == Assessment.type_id).where(Assessment.school_id == ctx.school_id))
    mine = class_ids(session, ctx)
    if mine is not None:
        stmt = stmt.where(Assessment.class_id.in_(mine)) if mine else stmt.where(Assessment.class_id == -1)
    if class_id:
        stmt = stmt.where(Assessment.class_id == class_id)
    if subject_id:
        stmt = stmt.where(Assessment.subject_id == subject_id)
    if status in ("draft", "published"):
        stmt = stmt.where(Assessment.status == status)
    if q and q.strip():
        stmt = stmt.where(func.lower(Assessment.title).contains(q.strip().lower()))
    rows = [r for r in session.execute(stmt.order_by(Assessment.date.desc(), Assessment.assessment_id.desc())).all()
            if overlaps(session, ctx, r[0].class_id, r[0].subject_id, r[0].sections)]
    names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == ctx.school_id))}
    page_rows = rows[(page - 1) * page_size: page * page_size]
    return dict(items=[to_json(session, ctx, *r, names=names) for r in page_rows], total=len(rows), page=page, page_size=page_size)


def create_assessment(session: Session, ctx: Ctx, class_id: int, subject_id: int, type_id: int, title: str, on: Date, max_marks: float,
                      sections: Optional[Sequence[str]], topics: Sequence[Tuple[int, float]]) -> dict:
    cls = _own(session, Class, ctx.school_id, class_id, "Class")
    sub = _own(session, Subject, ctx.school_id, subject_id, "Subject")
    if sub.class_id != class_id:
        raise MarksError(422, "%s does not belong to Class %d." % (sub.name, cls.grade))
    typ = _check_type(session, ctx.school_id, type_id)
    if not title.strip():
        raise MarksError(422, "A title is required.")
    secs = normalise_sections(session, class_id, sections, cls.grade)
    if not can_mark(session, ctx, class_id, subject_id, secs):
        raise MarksError(403, "You can only create assessments for the classes, sections and subjects you are assigned to.")
    plan = validate_plan(session, ctx.school_id, subject_id, max_marks, topics)
    a = Assessment(school_id=ctx.school_id, class_id=class_id, subject_id=subject_id, type_id=type_id, title=title.strip(), date=on, max_marks=max_marks,
                   erp_exam_ref=None, plan=plan, status="draft", sections=secs, created_by=ctx.user)
    session.add(a)
    session.flush()
    return to_json(session, ctx, a, cls, sub, typ)


def _draft_for_edit(session: Session, ctx: Ctx, assessment_id: int):
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    if a.erp_exam_ref:
        raise MarksError(409, "This assessment comes from the ERP and is read-only here.")
    if a.status != "draft":
        raise MarksError(409, "This assessment is published, so it is locked.")
    if not can_mark(session, ctx, a.class_id, a.subject_id, a.sections):
        raise MarksError(403, "You can only change assessments for the classes, sections and subjects you are assigned to.")
    return a, cls, sub, typ


def update_assessment(session: Session, ctx: Ctx, assessment_id: int, title: Optional[str], on: Optional[Date], type_id: Optional[int], max_marks: Optional[float],
                      topics: Optional[Sequence[Tuple[int, float]]], sections: Optional[Sequence[str]], sections_given: bool) -> dict:
    a, cls, sub, typ = _draft_for_edit(session, ctx, assessment_id)
    if title is not None:
        if not title.strip():
            raise MarksError(422, "A title is required.")
        a.title = title.strip()
    if on is not None:
        a.date = on
    if type_id is not None and type_id != a.type_id:
        if a.for_student_id:
            raise MarksError(422, "A reassessment keeps its type.")
        typ = _check_type(session, ctx.school_id, type_id)
        a.type_id = typ.type_id
    if sections_given:
        secs = normalise_sections(session, a.class_id, sections, cls.grade)
        if not can_mark(session, ctx, a.class_id, a.subject_id, secs):
            raise MarksError(403, "You can only use sections you are assigned to.")
        a.sections = secs
    if (max_marks is not None) != (topics is not None):
        raise MarksError(422, "To change the marks, send the maximum marks and the topic marks together.")
    cleared = 0
    if topics is not None:
        from app.services.sheets import clear_for_topics                    # local import: sheets imports this module
        a.plan = validate_plan(session, ctx.school_id, a.subject_id, max_marks, topics)
        a.max_marks = max_marks
        cleared = clear_for_topics(session, assessment_id, a.plan)
    session.flush()
    return dict(to_json(session, ctx, a, cls, sub, typ), cleared_marks=cleared)


def delete_assessment(session: Session, ctx: Ctx, assessment_id: int) -> None:
    from app.services.sheets import delete_for_assessment
    a, _, _, _ = _draft_for_edit(session, ctx, assessment_id)
    if a.for_student_id or session.scalar(select(func.count()).select_from(Intervention).where(Intervention.reassessment_id == assessment_id)):
        raise MarksError(409, "This reassessment belongs to a practice cycle, so it cannot be deleted.")
    delete_for_assessment(session, assessment_id)
    session.delete(a)
