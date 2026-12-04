"""Academic years, classes and sections for one school. Every rule that protects history lives here.

- A school has one *current* year. A year that has classes cannot be deleted or renamed (classes name it by label).
- A class is a grade in an academic year. A class with students or assessments cannot be deleted.
- A section is a division of a class (A, B ...). A section students are in cannot be deleted.
"""
from __future__ import annotations

import re
from datetime import date
from typing import List, Optional

from sqlalchemy import String, cast, func, select
from sqlalchemy.orm import Session

from app.models import AcademicYear, Assessment, Class, Domain, Enrolment, School, Section, Subject, TeacherAssignment, Topic

YEAR_RE = re.compile(r"^(\d{4})-(\d{2})$")


class AcademicsError(ValueError):
    """A validation or history-protecting rule; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def year_bounds(label: str) -> tuple:
    """'2026-27' -> (2026-04-01, 2027-03-31)."""
    y = int(label[:4])
    return date(y, 4, 1), date(y + 1, 3, 31)


def _check_label(label: str) -> str:
    label = label.strip()
    m = YEAR_RE.match(label)
    if not m or (int(m.group(1)) + 1) % 100 != int(m.group(2)):
        raise AcademicsError(422, "Write the year like 2026-27 (the second part is the next year).")
    return label


def ensure_academic_year(session: Session, school_id: int, label: str) -> AcademicYear:
    """Used when classes are created from a board template: the year exists, and the school's first year is current."""
    y = session.scalar(select(AcademicYear).where(AcademicYear.school_id == school_id, AcademicYear.label == label))
    if y is None:
        a, b = year_bounds(label)
        first = session.scalar(select(func.count()).select_from(AcademicYear).where(AcademicYear.school_id == school_id)) == 0
        y = AcademicYear(school_id=school_id, label=label, start_date=a, end_date=b, is_current=first)
        session.add(y)
        session.flush()
    return y


def _own(session: Session, model, school_id: int, pk: int, what: str):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        raise AcademicsError(404, "%s not found." % what)
    return obj


# ------------------------------------------------------------------- years
def year_json(session: Session, y: AcademicYear) -> dict:
    n = session.scalar(select(func.count()).select_from(Class).where(Class.school_id == y.school_id, Class.academic_year == y.label))
    return dict(id=y.year_id, label=y.label, start_date=y.start_date.isoformat(), end_date=y.end_date.isoformat(), is_current=y.is_current, classes=n)


def list_years(session: Session, school_id: int) -> List[dict]:
    ys = session.scalars(select(AcademicYear).where(AcademicYear.school_id == school_id).order_by(AcademicYear.label.desc()))
    return [year_json(session, y) for y in ys]


def _make_only_current(session: Session, y: AcademicYear) -> None:
    for other in session.scalars(select(AcademicYear).where(AcademicYear.school_id == y.school_id, AcademicYear.year_id != y.year_id)):
        other.is_current = False
    y.is_current = True


def create_year(session: Session, school_id: int, label: str, start: Optional[date], end: Optional[date], make_current: bool) -> AcademicYear:
    label = _check_label(label)
    if session.scalar(select(AcademicYear).where(AcademicYear.school_id == school_id, AcademicYear.label == label)):
        raise AcademicsError(409, "The year %s already exists." % label)
    d_start, d_end = year_bounds(label)
    start, end = start or d_start, end or d_end
    if end <= start:
        raise AcademicsError(422, "The year must end after it starts.")
    first = session.scalar(select(func.count()).select_from(AcademicYear).where(AcademicYear.school_id == school_id)) == 0
    y = AcademicYear(school_id=school_id, label=label, start_date=start, end_date=end, is_current=False)
    session.add(y)
    session.flush()
    if first or make_current:
        _make_only_current(session, y)
    return y


def update_year(session: Session, school_id: int, year_id: int, label: Optional[str], start: Optional[date], end: Optional[date],
                is_current: Optional[bool]) -> AcademicYear:
    y = _own(session, AcademicYear, school_id, year_id, "Academic year")
    if label is not None and label.strip() != y.label:
        label = _check_label(label)
        if session.scalar(select(func.count()).select_from(Class).where(Class.school_id == school_id, Class.academic_year == y.label)):
            raise AcademicsError(409, "%s has classes, so its name cannot change." % y.label)
        if session.scalar(select(AcademicYear).where(AcademicYear.school_id == school_id, AcademicYear.label == label)):
            raise AcademicsError(409, "The year %s already exists." % label)
        y.label = label
    y.start_date, y.end_date = start or y.start_date, end or y.end_date
    if y.end_date <= y.start_date:
        raise AcademicsError(422, "The year must end after it starts.")
    if is_current is True:
        _make_only_current(session, y)
    elif is_current is False and y.is_current:
        raise AcademicsError(409, "A school always has a current year. Make another year current instead.")
    session.flush()
    return y


def delete_year(session: Session, school_id: int, year_id: int) -> None:
    y = _own(session, AcademicYear, school_id, year_id, "Academic year")
    if session.scalar(select(func.count()).select_from(Class).where(Class.school_id == school_id, Class.academic_year == y.label)):
        raise AcademicsError(409, "%s has classes. Remove them first." % y.label)
    if y.is_current and session.scalar(select(func.count()).select_from(AcademicYear).where(AcademicYear.school_id == school_id)) > 1:
        raise AcademicsError(409, "That is the current year. Make another year current first.")
    session.delete(y)


# ----------------------------------------------------------------- classes
def class_json(session: Session, c: Class) -> dict:
    count = lambda col, *where: session.scalar(select(func.count()).select_from(col).where(*where))  # noqa: E731
    return dict(id=c.class_id, grade=c.grade, academic_year=c.academic_year,
                sections=[s.name for s in session.scalars(select(Section).where(Section.class_id == c.class_id).order_by(Section.name))],
                subjects=count(Subject, Subject.class_id == c.class_id),
                students=count(Enrolment, Enrolment.class_id == c.class_id, Enrolment.status == "active"))


def list_classes(session: Session, school_id: int, year: Optional[str], q: Optional[str], page: int, page_size: int,
                 only: Optional[set] = None) -> dict:
    stmt = select(Class).where(Class.school_id == school_id)
    if only is not None:                                  # a teacher: only the classes they are assigned to
        stmt = stmt.where(Class.class_id.in_(only)) if only else stmt.where(Class.class_id == -1)
    if year and year.strip().lower() == "current":          # the school's current year, so pages need not name it
        stmt = stmt.where(Class.academic_year == session.scalar(select(AcademicYear.label).where(AcademicYear.school_id == school_id, AcademicYear.is_current.is_(True))))
    elif year and year.strip():
        stmt = stmt.where(Class.academic_year.contains(year.strip()))   # partial: typing 2026 finds 2026-27
    if q and q.strip():
        stmt = stmt.where(cast(Class.grade, String).contains(q.strip().lower().replace("class", "").strip()))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.scalars(stmt.order_by(Class.academic_year.desc(), Class.grade).limit(page_size).offset((page - 1) * page_size)).all()
    return dict(items=[class_json(session, c) for c in rows], total=total, page=page, page_size=page_size)


def create_class(session: Session, school_id: int, grade: int, year_label: str, from_template: bool) -> Class:
    if not 1 <= grade <= 12:
        raise AcademicsError(422, "Class must be between 1 and 12.")
    if session.scalar(select(AcademicYear).where(AcademicYear.school_id == school_id, AcademicYear.label == year_label)) is None:
        raise AcademicsError(404, "Academic year %s not found. Add it first." % year_label)
    if session.scalar(select(Class).where(Class.school_id == school_id, Class.grade == grade, Class.academic_year == year_label)):
        raise AcademicsError(409, "Class %d already exists in %s." % (grade, year_label))
    school = session.get(School, school_id)
    from app.services.board_templates import TEMPLATES, clone_template_to_school     # local import: board_templates imports this module
    if from_template:
        if grade not in TEMPLATES.get(school.board, {}):
            raise AcademicsError(422, "The %s board has no ready-made Class %d. Create it empty instead." % (school.board, grade))
        return clone_template_to_school(session, school_id, school.board, grade=grade, academic_year=year_label, school_name=school.name)
    c = Class(school_id=school_id, grade=grade, academic_year=year_label)
    session.add(c)
    session.flush()
    return c


def delete_class(session: Session, school_id: int, class_id: int) -> None:
    c = _own(session, Class, school_id, class_id, "Class")
    if session.scalar(select(func.count()).select_from(Enrolment).where(Enrolment.class_id == class_id)):
        raise AcademicsError(409, "Class %d has students enrolled, so it cannot be deleted." % c.grade)
    if session.scalar(select(func.count()).select_from(Assessment).where(Assessment.class_id == class_id)):
        raise AcademicsError(409, "Class %d has assessments, so it cannot be deleted." % c.grade)
    subject_ids = list(session.scalars(select(Subject.subject_id).where(Subject.class_id == class_id)))
    domain_ids = list(session.scalars(select(Domain.domain_id).where(Domain.subject_id.in_(subject_ids)))) if subject_ids else []
    if domain_ids:
        session.query(Topic).filter(Topic.domain_id.in_(domain_ids)).delete(synchronize_session=False)
        session.query(Domain).filter(Domain.domain_id.in_(domain_ids)).delete(synchronize_session=False)
    if subject_ids:
        session.query(Subject).filter(Subject.subject_id.in_(subject_ids)).delete(synchronize_session=False)
    session.query(TeacherAssignment).filter(TeacherAssignment.class_id == class_id).delete(synchronize_session=False)
    session.query(Section).filter(Section.class_id == class_id).delete(synchronize_session=False)
    session.delete(c)


# ---------------------------------------------------------------- sections
def list_sections(session: Session, school_id: int, class_id: int) -> List[dict]:
    _own(session, Class, school_id, class_id, "Class")
    out = []
    for s in session.scalars(select(Section).where(Section.class_id == class_id).order_by(Section.name)):
        n = session.scalar(select(func.count()).select_from(Enrolment).where(Enrolment.class_id == class_id, Enrolment.section == s.name))
        out.append(dict(id=s.section_id, name=s.name, students=n))
    return out


def add_section(session: Session, school_id: int, class_id: int, name: str) -> Section:
    c = _own(session, Class, school_id, class_id, "Class")
    name = name.strip()
    if not name or len(name) > 20:
        raise AcademicsError(422, "A section name is 1 to 20 characters, for example A.")
    if session.scalar(select(Section).where(Section.class_id == class_id, func.lower(Section.name) == name.lower())):
        raise AcademicsError(409, "Section %s already exists in Class %d." % (name, c.grade))
    s = Section(school_id=school_id, class_id=class_id, name=name)
    session.add(s)
    session.flush()
    return s


def delete_section(session: Session, school_id: int, section_id: int) -> None:
    s = _own(session, Section, school_id, section_id, "Section")
    if session.scalar(select(func.count()).select_from(Enrolment).where(Enrolment.class_id == s.class_id, Enrolment.section == s.name)):
        raise AcademicsError(409, "Students are in section %s, so it cannot be deleted." % s.name)
    if session.scalar(select(func.count()).select_from(TeacherAssignment).where(TeacherAssignment.section_id == section_id)):
        raise AcademicsError(409, "Teachers are assigned to section %s. Remove those assignments first." % s.name)
    session.delete(s)
