"""Teachers and their assignments.

A teacher is a user with an active 'teacher' membership in the school. An assignment says that teacher teaches a class, optionally
narrowed to one section and/or one subject (empty = all). A class teacher covers the whole class or section, so it has no subject.
"""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Class, Invitation, Membership, Section, Subject, TeacherAssignment, User


class AssignmentError(ValueError):
    """A validation rule; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _own(session: Session, model, school_id: int, pk: int, what: str):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        raise AssignmentError(404, "%s not found." % what)
    return obj


def _teacher_membership(session: Session, school_id: int, user_id: int) -> Optional[Membership]:
    return session.scalar(select(Membership).where(Membership.school_id == school_id, Membership.user_id == user_id,
                                                   Membership.role == "teacher", Membership.status == "active"))


# ----------------------------------------------------------------- teachers
def list_teachers(session: Session, school_id: int) -> dict:
    counts = dict(session.execute(select(TeacherAssignment.user_id, func.count()).where(TeacherAssignment.school_id == school_id)
                                  .group_by(TeacherAssignment.user_id)).all())
    teachers = [dict(user_id=u.user_id, name=u.name, email=u.email, status=m.status, assignments=counts.get(u.user_id, 0),
                     last_login=u.last_login_at.isoformat() if u.last_login_at else None)
                for m, u in session.execute(select(Membership, User).join(User, User.user_id == Membership.user_id)
                                            .where(Membership.school_id == school_id, Membership.role == "teacher").order_by(User.name))]
    now = datetime.utcnow()
    pending = [dict(email=i.email, name=i.name, expires_at=i.expires_at.isoformat())
               for i in session.scalars(select(Invitation).where(Invitation.school_id == school_id, Invitation.role == "teacher",
                                                                 Invitation.accepted_at.is_(None), Invitation.revoked_at.is_(None),
                                                                 Invitation.expires_at > now).order_by(Invitation.created_at.desc()))]
    return dict(teachers=teachers, pending=pending)


# -------------------------------------------------------------- assignments
def _json(a: TeacherAssignment, user: User, cls: Class, section: Optional[Section], subject: Optional[Subject]) -> dict:
    return dict(id=a.assignment_id, user_id=user.user_id, teacher=user.name, class_id=cls.class_id, grade=cls.grade, academic_year=cls.academic_year,
                section_id=a.section_id, section=section.name if section else None, subject_id=a.subject_id, subject=subject.name if subject else None,
                is_class_teacher=a.is_class_teacher)


def _query(school_id: int):
    return (select(TeacherAssignment, User, Class, Section, Subject)
            .join(User, User.user_id == TeacherAssignment.user_id).join(Class, Class.class_id == TeacherAssignment.class_id)
            .outerjoin(Section, Section.section_id == TeacherAssignment.section_id).outerjoin(Subject, Subject.subject_id == TeacherAssignment.subject_id)
            .where(TeacherAssignment.school_id == school_id))


def list_assignments(session: Session, school_id: int, user_id: Optional[int], class_id: Optional[int], q: Optional[str], page: int, page_size: int) -> dict:
    stmt = _query(school_id)
    if user_id:
        stmt = stmt.where(TeacherAssignment.user_id == user_id)
    if class_id:
        stmt = stmt.where(TeacherAssignment.class_id == class_id)
    if q and q.strip():
        like = q.strip().lower()
        stmt = stmt.where(or_(func.lower(User.name).contains(like), func.lower(func.coalesce(Subject.name, "")).contains(like)))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.execute(stmt.order_by(User.name, Class.grade, TeacherAssignment.assignment_id).limit(page_size).offset((page - 1) * page_size)).all()
    return dict(items=[_json(*r) for r in rows], total=total, page=page, page_size=page_size)


def my_assignments(session: Session, school_id: int, user_id: int) -> list:
    return [_json(*r) for r in session.execute(_query(school_id).where(TeacherAssignment.user_id == user_id)
                                               .order_by(Class.grade, TeacherAssignment.assignment_id)).all()]


def create_assignment(session: Session, school_id: int, user_id: int, class_id: int, section_id: Optional[int], subject_id: Optional[int],
                      is_class_teacher: bool) -> dict:
    if _teacher_membership(session, school_id, user_id) is None:
        raise AssignmentError(404, "That person is not an active teacher of this school. Invite them as a teacher first.")
    cls = _own(session, Class, school_id, class_id, "Class")
    section = subject = None
    if section_id is not None:
        section = _own(session, Section, school_id, section_id, "Section")
        if section.class_id != class_id:
            raise AssignmentError(422, "Section %s does not belong to Class %d." % (section.name, cls.grade))
    if subject_id is not None:
        subject = _own(session, Subject, school_id, subject_id, "Subject")
        if subject.class_id != class_id:
            raise AssignmentError(422, "%s does not belong to Class %d." % (subject.name, cls.grade))
    if is_class_teacher:
        if subject_id is not None:
            raise AssignmentError(422, "A class teacher looks after the whole class, so leave the subject empty. "
                                       "Add a separate assignment for the subject they teach.")
        other = session.execute(select(TeacherAssignment, User).join(User, User.user_id == TeacherAssignment.user_id).where(
            TeacherAssignment.class_id == class_id, TeacherAssignment.is_class_teacher.is_(True),
            TeacherAssignment.section_id.is_(None) if section_id is None else TeacherAssignment.section_id == section_id)).first()
        if other is not None:
            where = "Class %d%s" % (cls.grade, " section %s" % section.name if section else "")
            raise AssignmentError(409, "%s is already the class teacher of %s. Remove that assignment first." % (other[1].name, where))
    dup = session.scalar(select(TeacherAssignment).where(
        TeacherAssignment.user_id == user_id, TeacherAssignment.class_id == class_id,
        TeacherAssignment.section_id.is_(None) if section_id is None else TeacherAssignment.section_id == section_id,
        TeacherAssignment.subject_id.is_(None) if subject_id is None else TeacherAssignment.subject_id == subject_id))
    if dup is not None:
        raise AssignmentError(409, "That assignment already exists.")
    a = TeacherAssignment(school_id=school_id, user_id=user_id, class_id=class_id, section_id=section_id, subject_id=subject_id, is_class_teacher=is_class_teacher)
    session.add(a)
    session.flush()
    return _json(a, session.get(User, user_id), cls, section, subject)


def delete_assignment(session: Session, school_id: int, assignment_id: int) -> None:
    session.delete(_own(session, TeacherAssignment, school_id, assignment_id, "Assignment"))
