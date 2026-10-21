"""Platform operations on schools: list, create (with the board template and the first admin's invitation).

Creating a school is one transaction. If anything fails (bad email, unknown board) nothing is left half-built.
"""
from __future__ import annotations

from datetime import date
from typing import List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Class, Membership, School, Subject
from app.services import auth as auth_svc
from app.services.board_templates import TEMPLATES, clone_template_to_school, list_boards
from app.models import User


class SchoolError(ValueError):
    """A validation rule; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def academic_year_label(start: date) -> str:
    """April 2026 -> '2026-27'."""
    return "%d-%02d" % (start.year, (start.year + 1) % 100)


def board_info() -> List[dict]:
    return [dict(board=b, grades=sorted(TEMPLATES[b])) for b in list_boards()]


def list_schools(session: Session, q: Optional[str], page: int, page_size: int) -> dict:
    stmt = select(School)
    if q and q.strip():
        stmt = stmt.where(func.lower(School.name).contains(q.strip().lower()))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.scalars(stmt.order_by(School.name).limit(page_size).offset((page - 1) * page_size)).all()
    items = []
    for s in rows:
        classes = session.scalar(select(func.count()).select_from(Class).where(Class.school_id == s.school_id))
        subjects = session.scalar(select(func.count()).select_from(Subject).where(Subject.school_id == s.school_id))
        admins = session.scalar(select(func.count()).select_from(Membership).where(Membership.school_id == s.school_id, Membership.role == "school_admin",
                                                                                   Membership.status == "active"))
        items.append(dict(id=s.school_id, name=s.name, board=s.board, academic_year=academic_year_label(s.academic_year_start),
                          classes=classes, subjects=subjects, admins=admins))
    return dict(items=items, total=total, page=page, page_size=page_size)


def create_school(session: Session, by: User, name: str, board: str, year_start: date, admin_name: str, admin_email: str) -> Tuple[School, int]:
    name, board = name.strip(), board.strip().upper()
    if not name:
        raise SchoolError(422, "A school name is required.")
    if board not in TEMPLATES:
        raise SchoolError(422, "Board must be one of: %s." % ", ".join(list_boards()))
    if session.scalar(select(School).where(func.lower(School.name) == name.lower())):
        raise SchoolError(409, "A school called %s already exists." % name)
    school = School(name=name, board=board, academic_year_start=year_start)
    session.add(school)
    session.flush()                                            # gives the school its id
    year = academic_year_label(year_start)
    grades = sorted(TEMPLATES[board])
    for grade in grades:                                       # the school gets its own editable copy of every grade the board template has
        clone_template_to_school(session, school.school_id, board, grade=grade, academic_year=year, school_name=name)
    try:
        auth_svc.invite(session, school.school_id, by, admin_email, admin_name, "school_admin")
    except auth_svc.AuthError as e:
        raise SchoolError(e.status, e.message)
    auth_svc.audit(session, "school.created", by, school.school_id, 201, dict(name=name, board=board))
    return school, len(grades)
