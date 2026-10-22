"""Who may see which classes and students.

- An admin (and the legacy header stub, which has no user id) is unrestricted.
- A teacher sees the classes they are assigned to. If EVERY assignment they hold in a class is limited to certain sections, they see only
  the students in those sections of that class. A teacher with no assignments sees nothing.
- A student sees only themselves and a parent only their linked children (see deps.can_view_student).

Subject narrowing of an assignment is not applied to viewing (the analytics views mix subjects); it will apply to marks entry.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, FrozenSet, Optional, Set

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import Ctx, can_view_student
from app.models import Enrolment, Section, Student, TeacherAssignment


@dataclass
class Scope:
    classes: Dict[int, Optional[FrozenSet[str]]]     # class_id -> allowed section names (lower case), or None = every section


def teacher_scope(session: Session, ctx: Ctx) -> Optional[Scope]:
    """None means unrestricted."""
    if ctx.role != "teacher" or ctx.user_id is None:
        return None
    classes: Dict[int, Optional[set]] = {}
    rows = session.execute(select(TeacherAssignment.class_id, Section.name).outerjoin(Section, Section.section_id == TeacherAssignment.section_id)
                           .where(TeacherAssignment.school_id == ctx.school_id, TeacherAssignment.user_id == ctx.user_id)).all()
    for class_id, section in rows:
        if section is None:
            classes[class_id] = None                                   # one whole-class assignment opens every section
        elif class_id not in classes:
            classes[class_id] = {section.lower()}
        elif classes[class_id] is not None:
            classes[class_id].add(section.lower())
    return Scope({c: (None if s is None else frozenset(s)) for c, s in classes.items()})


def class_ids(session: Session, ctx: Ctx) -> Optional[Set[int]]:
    """The classes this person may open; None = all."""
    sc = teacher_scope(session, ctx)
    return None if sc is None else set(sc.classes)


def require_class(session: Session, ctx: Ctx, class_id: int) -> None:
    ids = class_ids(session, ctx)
    if ids is not None and class_id not in ids:
        raise HTTPException(403, "You are not assigned to this class.")


def allowed_student_ids(session: Session, ctx: Ctx, class_id: Optional[int] = None) -> Optional[Set[int]]:
    """Students (with an active enrolment) this person may see, optionally within one class; None = all."""
    sc = teacher_scope(session, ctx)
    if sc is None:
        return None
    out: Set[int] = set()
    for cid, sections in sc.classes.items():
        if class_id is not None and cid != class_id:
            continue
        stmt = select(Enrolment.student_id).where(Enrolment.school_id == ctx.school_id, Enrolment.class_id == cid, Enrolment.status == "active")
        if sections is not None:
            stmt = stmt.where(func.lower(func.coalesce(Enrolment.section, "")).in_(sections))
        out.update(session.scalars(stmt))
    return out


def require_student(session: Session, ctx: Ctx, student_id: int) -> None:
    """Students and parents: only themselves / their children. Teachers: only students in their classes and sections."""
    can_view_student(ctx, student_id)                                  # admin and teacher pass this first check; student and parent are limited here
    stu = session.get(Student, student_id)
    if stu is None or stu.school_id != ctx.school_id:
        raise HTTPException(404, "Student not found")                  # another school's student: no hint that they exist
    if ctx.role == "teacher":
        ids = allowed_student_ids(session, ctx)
        if ids is not None and student_id not in ids:
            raise HTTPException(403, "This student is not in one of your classes.")
