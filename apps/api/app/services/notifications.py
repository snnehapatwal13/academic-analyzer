"""Create in-app notifications and (optionally) send email for important events."""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Enrolment, Membership, Notification, TeacherAssignment, User
from app.services import mailer


def create(session: Session, school_id: int, user_id: int, kind: str,
           title: str, body: str, entity_type: Optional[str] = None,
           entity_id: Optional[int] = None) -> Notification:
    n = Notification(school_id=school_id, user_id=user_id, kind=kind,
                     title=title, body=body, entity_type=entity_type, entity_id=entity_id)
    session.add(n)
    return n


def _staff_for_class(session: Session, school_id: int, class_id: int) -> list[int]:
    """User IDs of all teachers assigned to this class + school admins."""
    teacher_ids = list(session.scalars(
        select(TeacherAssignment.user_id)
        .where(TeacherAssignment.class_id == class_id, TeacherAssignment.school_id == school_id)
    ).all())
    admin_ids = list(session.scalars(
        select(Membership.user_id)
        .where(Membership.school_id == school_id, Membership.role == "school_admin", Membership.status == "active")
    ).all())
    seen: set[int] = set()
    result: list[int] = []
    for uid in teacher_ids + admin_ids:
        if uid not in seen:
            seen.add(uid)
            result.append(uid)
    return result


def notify_staff_for_class(session: Session, school_id: int, class_id: int,
                            kind: str, title: str, body: str,
                            entity_type: Optional[str] = None, entity_id: Optional[int] = None,
                            send_email: bool = False) -> None:
    for uid in _staff_for_class(session, school_id, class_id):
        create(session, school_id, uid, kind, title, body, entity_type, entity_id)
        if send_email:
            u = session.get(User, uid)
            if u:
                mailer.send(u.email, title, body)


def notify_admins(session: Session, school_id: int, kind: str, title: str, body: str,
                  entity_type: Optional[str] = None, entity_id: Optional[int] = None) -> None:
    for uid in session.scalars(
        select(Membership.user_id)
        .where(Membership.school_id == school_id, Membership.role == "school_admin", Membership.status == "active")
    ).all():
        create(session, school_id, uid, kind, title, body, entity_type, entity_id)


def notify_high_risk(session: Session, school_id: int, student_ids: list[int]) -> None:
    """After a recompute, create risk_high notifications for students newly at High risk.
    Skips students that already have an unread risk_high notification in the last 7 days."""
    from app.models import PredictionRecord
    now = datetime.utcnow()
    window = now - timedelta(days=7)
    latest_sub = (
        select(PredictionRecord.student_id, PredictionRecord.risk)
        .where(PredictionRecord.school_id == school_id,
               PredictionRecord.subject_id.is_(None),
               PredictionRecord.scenario == "official",
               PredictionRecord.student_id.in_(student_ids))
        .order_by(PredictionRecord.student_id, PredictionRecord.pred_id.desc())
        .distinct(PredictionRecord.student_id)
    )
    from app.models import Student
    high_risk_ids = [row[0] for row in session.execute(latest_sub).all() if row[1] == "High"]
    if not high_risk_ids:
        return
    # find existing recent notifications to avoid spam
    from sqlalchemy import and_
    recent_notif_student_ids: set[int] = set(session.scalars(
        select(Notification.entity_id)
        .where(Notification.school_id == school_id, Notification.kind == "risk_high",
               Notification.entity_type == "student", Notification.entity_id.in_(high_risk_ids),
               Notification.created_at >= window, Notification.read == False)  # noqa: E712
    ).all())
    new_high = [sid for sid in high_risk_ids if sid not in recent_notif_student_ids]
    if not new_high:
        return
    # fetch student names and their current enrolment to find their class
    students = {s.student_id: s for s in session.scalars(
        select(Student).where(Student.student_id.in_(new_high), Student.school_id == school_id)
    ).all()}
    enrolments: dict[int, int] = {}  # student_id → class_id
    for e in session.scalars(
        select(Enrolment).where(Enrolment.student_id.in_(new_high), Enrolment.school_id == school_id, Enrolment.status == "active")
    ).all():
        enrolments[e.student_id] = e.class_id
    for st_id in new_high:
        name = students[st_id].name if st_id in students else f"Student {st_id}"
        class_id = enrolments.get(st_id)
        body = f"{name} is now at High risk. Review their report and consider assigning practice."
        if class_id:
            notify_staff_for_class(session, school_id, class_id, "risk_high",
                                   f"High risk: {name}", body, "student", st_id)
        else:
            notify_admins(session, school_id, "risk_high", f"High risk: {name}", body, "student", st_id)
