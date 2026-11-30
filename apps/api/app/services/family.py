"""Student logins and parents (guardians), one student at a time or in bulk from a CSV.

- A student has at most one login (a Membership with role 'student'), or one invitation waiting to become it.
- A parent can be linked to several children. If the person is already a parent in this school they are linked straight away
  (no email); otherwise they get an invitation, and accepting it creates the link.
- Unlinking a parent never deletes their account.
"""
from __future__ import annotations

import csv
import io
from datetime import datetime
from typing import Dict, List, Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import security as sec
from app.models import Guardian, Invitation, Membership, Student, User
from app.services import auth as auth_svc

RELATIONSHIPS = ("mother", "father", "guardian", "other")
MAX_ROWS = 500                          # every row can send an email
MAX_BYTES = 1_000_000
TEMPLATE = "admission_no,role,name,email,relationship\nA1001,student,Asha Verma,asha@example.com,\nA1001,parent,Rita Verma,rita@example.com,mother\n"
ALIASES = {
    "admission_no": {"admission_no", "admission_number", "admission_no.", "adm_no", "admission"},
    "role": {"role", "type", "account"},
    "name": {"name", "full_name", "person"},
    "email": {"email", "email_address", "e-mail", "mail"},
    "relationship": {"relationship", "relation"},
}


class FamilyError(ValueError):
    """A validation or conflict rule; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _student(session: Session, school_id: int, student_id: int) -> Student:
    s = session.get(Student, student_id)
    if s is None or s.school_id != school_id:
        raise FamilyError(404, "Student not found.")
    return s


def _relationship(value: Optional[str]) -> str:
    v = (value or "").strip().lower() or "guardian"
    if v not in RELATIONSHIPS:
        raise FamilyError(422, "Relationship must be one of: %s." % ", ".join(RELATIONSHIPS))
    return v


def _pending(session: Session, school_id: int, student_id: int, role: Optional[str] = None) -> List[Invitation]:
    stmt = select(Invitation).where(Invitation.school_id == school_id, Invitation.student_id == student_id, Invitation.accepted_at.is_(None),
                                    Invitation.revoked_at.is_(None), Invitation.expires_at > datetime.utcnow())
    if role:
        stmt = stmt.where(Invitation.role == role)
    return list(session.scalars(stmt.order_by(Invitation.created_at.desc())))


# ------------------------------------------------------------------- reading
def access(session: Session, school_id: int, student_id: int) -> dict:
    s = _student(session, school_id, student_id)
    login = session.execute(select(Membership, User).join(User, User.user_id == Membership.user_id).where(
        Membership.school_id == school_id, Membership.student_id == student_id, Membership.role == "student")).first()
    waiting = _pending(session, school_id, student_id, "student")
    if login:
        student_login = dict(status="active" if login[0].status == "active" else "disabled", name=login[1].name, email=login[1].email)
    elif waiting:
        student_login = dict(status="invited", name=waiting[0].name, email=waiting[0].email)
    else:
        student_login = dict(status="none", name=None, email=None)
    guardians = [dict(guardian_id=g.guardian_id, user_id=u.user_id, name=u.name, email=u.email, relationship=g.relationship)
                 for g, u in session.execute(select(Guardian, User).join(User, User.user_id == Guardian.user_id).where(
                     Guardian.school_id == school_id, Guardian.student_id == student_id).order_by(User.name))]
    parents_waiting = [dict(invitation_id=i.invitation_id, name=i.name, email=i.email, relationship=i.relationship, expires_at=i.expires_at.isoformat())
                       for i in _pending(session, school_id, student_id, "parent")]
    return dict(student=dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no), student_login=student_login,
                student_invitation_id=waiting[0].invitation_id if waiting and not login else None, guardians=guardians, pending_parents=parents_waiting)


# ------------------------------------------------------------------- changes
def invite_student_login(session: Session, school_id: int, inviter: Optional[User], student_id: int, email: str, name: str) -> dict:
    s = _student(session, school_id, student_id)
    taken = session.scalar(select(Membership).where(Membership.school_id == school_id, Membership.student_id == student_id, Membership.role == "student"))
    if taken is not None:
        raise FamilyError(409, "%s already has a student login." % s.name)
    if _pending(session, school_id, student_id, "student"):
        raise FamilyError(409, "%s already has a student invitation waiting. Cancel it first to invite a different address." % s.name)
    try:
        inv, _ = auth_svc.invite(session, school_id, inviter, email, name or s.name, "student", student_id)
    except auth_svc.AuthError as e:
        raise FamilyError(e.status, e.message)
    return dict(invited=True, linked=False, email=inv.email)


def add_guardian(session: Session, school_id: int, inviter: Optional[User], student_id: int, email: str, name: str, relationship: Optional[str]) -> dict:
    s = _student(session, school_id, student_id)
    rel = _relationship(relationship)
    email_n = sec.normalise_email(email)
    user = session.scalar(select(User).where(User.email == email_n))
    parent = user is not None and session.scalar(select(Membership).where(Membership.school_id == school_id, Membership.user_id == user.user_id,
                                                                          Membership.role == "parent", Membership.status == "active")) is not None
    if parent:                                          # already a parent here: link straight away, no email
        if session.scalar(select(Guardian).where(Guardian.user_id == user.user_id, Guardian.student_id == student_id)):
            raise FamilyError(409, "%s is already linked to %s." % (user.name, s.name))
        session.add(Guardian(school_id=school_id, user_id=user.user_id, student_id=student_id, relationship=rel))
        session.flush()
        auth_svc.audit(session, "guardian.linked", inviter, school_id, 200, {"student_id": student_id, "parent": email_n})
        return dict(invited=False, linked=True, email=email_n)
    if not (name or "").strip():
        raise FamilyError(422, "Enter the parent's name.")
    try:
        inv, _ = auth_svc.invite(session, school_id, inviter, email_n, name, "parent", student_id, rel)
    except auth_svc.AuthError as e:
        raise FamilyError(e.status, e.message)
    return dict(invited=True, linked=False, email=inv.email)


def remove_guardian(session: Session, school_id: int, guardian_id: int) -> None:
    g = session.get(Guardian, guardian_id)
    if g is None or g.school_id != school_id:
        raise FamilyError(404, "Link not found.")
    session.delete(g)


def revoke_invitation(session: Session, school_id: int, invitation_id: int) -> None:
    i = session.get(Invitation, invitation_id)
    if i is None or i.school_id != school_id or i.accepted_at is not None or i.revoked_at is not None:
        raise FamilyError(404, "No waiting invitation found.")
    i.revoked_at = datetime.utcnow()


# ---------------------------------------------------------------- bulk CSV
def _headers(fieldnames: List[str]) -> Dict[str, str]:
    found: Dict[str, str] = {}
    for raw in fieldnames or []:
        key = raw.strip().lower().replace(" ", "_")
        for canon, names in ALIASES.items():
            if key in names and canon not in found.values():
                found[raw] = canon
    return found


def run_bulk(session: Session, school_id: int, inviter: Optional[User], text: str, send: bool) -> dict:
    """Checks every row; with send=True also sends the invitations (or links existing parents). Bad rows are skipped and reported."""
    if len(text.encode("utf-8")) > MAX_BYTES:
        raise FamilyError(413, "That file is too large (1 MB at most).")
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    cols = _headers(reader.fieldnames or [])
    missing = [c for c in ("admission_no", "role", "name", "email") if c not in cols.values()]
    if missing:
        raise FamilyError(422, "The file needs these columns: %s. Found: %s." % (", ".join(missing), ", ".join(reader.fieldnames or []) or "none"))
    students = {(s.admission_no or "").lower(): s for s in session.scalars(select(Student).where(Student.school_id == school_id))}
    rows, seen = [], set()
    counts = dict(invite=0, link=0, error=0)
    for i, raw in enumerate(reader, start=2):
        if i - 1 > MAX_ROWS:
            raise FamilyError(413, "That file has more than %d rows. Split it into smaller files." % MAX_ROWS)
        row = {cols[k]: (v or "").strip() for k, v in raw.items() if k in cols}
        if not any(row.values()):
            continue
        res = dict(line=i, admission_no=row.get("admission_no", ""), role=row.get("role", "").lower(), name=row.get("name", ""),
                   email=row.get("email", ""), relationship=row.get("relationship", ""), status="error", errors=[])
        try:
            stu = students.get(row.get("admission_no", "").lower())
            if stu is None:
                raise FamilyError(422, "No student has admission number %s." % (row.get("admission_no") or "(empty)"))
            if res["role"] not in ("student", "parent"):
                raise FamilyError(422, "Role must be student or parent, not '%s'." % row.get("role", ""))
            if not row.get("name"):
                raise FamilyError(422, "Name is required.")
            key = (stu.student_id, res["role"], row.get("email", "").lower())
            if key in seen:
                raise FamilyError(422, "This person is already on an earlier line for this student.")
            if res["role"] == "student":
                if session.scalar(select(Membership).where(Membership.school_id == school_id, Membership.student_id == stu.student_id, Membership.role == "student")):
                    raise FamilyError(409, "%s already has a student login." % stu.name)
                if _pending(session, school_id, stu.student_id, "student"):
                    raise FamilyError(409, "%s already has a student invitation waiting." % stu.name)
                email_n = sec.normalise_email(row.get("email", ""))
                if "@" not in email_n or "." not in email_n.split("@")[-1]:
                    raise FamilyError(422, "Enter a valid email address.")
                action = "invite"
                if send:
                    invite_student_login(session, school_id, inviter, stu.student_id, email_n, row["name"])
            else:
                _relationship(row.get("relationship"))
                email_n = sec.normalise_email(row.get("email", ""))
                if "@" not in email_n or "." not in email_n.split("@")[-1]:
                    raise FamilyError(422, "Enter a valid email address.")
                user = session.scalar(select(User).where(User.email == email_n))
                is_parent = user is not None and session.scalar(select(Membership).where(Membership.school_id == school_id, Membership.user_id == user.user_id,
                                                                                         Membership.role == "parent", Membership.status == "active")) is not None
                if is_parent and session.scalar(select(Guardian).where(Guardian.user_id == user.user_id, Guardian.student_id == stu.student_id)):
                    raise FamilyError(409, "%s is already linked to %s." % (user.name, stu.name))
                action = "link" if is_parent else "invite"
                if send:
                    add_guardian(session, school_id, inviter, stu.student_id, email_n, row["name"], row.get("relationship"))
            seen.add(key)
            res["status"], res["student"] = action, stu.name
        except FamilyError as e:
            res["errors"].append(e.message)
        counts[res["status"] if res["status"] in counts else "error"] += 1
        rows.append(res)
    return dict(sent=send, counts=counts, total=len(rows), rows=rows)


TEACHER_TEMPLATE = "name,email\nMeena Iyer,meena@example.com\nRavi Shah,ravi@example.com\n"


def run_bulk_teachers(session: Session, school_id: int, inviter: Optional[User], text: str, send: bool) -> dict:
    """Teacher invitations from a name,email CSV. Bad rows are skipped and reported; send=False only checks."""
    if len(text.encode("utf-8")) > MAX_BYTES:
        raise FamilyError(413, "That file is too large (1 MB at most).")
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    cols = {(h or "").strip().lower(): h for h in (reader.fieldnames or [])}
    missing = [c for c in ("name", "email") if c not in cols]
    if missing:
        raise FamilyError(422, "The file needs these columns: %s. Found: %s." % (", ".join(missing), ", ".join(reader.fieldnames or []) or "none"))
    rows, seen, counts = [], set(), dict(invite=0, error=0)
    for i, raw in enumerate(reader, start=2):
        if i - 1 > MAX_ROWS:
            raise FamilyError(413, "That file has more than %d rows. Split it into smaller files." % MAX_ROWS)
        name, email = (raw.get(cols["name"]) or "").strip(), (raw.get(cols["email"]) or "").strip()
        if not (name or email):
            continue
        res = dict(line=i, name=name, email=email, status="error", errors=[])
        try:
            if not name:
                raise FamilyError(422, "A name is required.")
            key = email.lower()
            if key in seen:
                raise FamilyError(409, "%s appears twice in this file." % email)
            if send:
                try:
                    auth_svc.invite(session, school_id, inviter, email, name, "teacher", None)
                except auth_svc.AuthError as e:
                    raise FamilyError(e.status, e.message)
            else:
                n = sec.normalise_email(email)
                if "@" not in n or "." not in n.split("@")[-1]:
                    raise FamilyError(422, "Enter a valid email address.")
                u = session.scalar(select(User).where(User.email == n))
                if u and session.scalar(select(Membership).where(Membership.user_id == u.user_id, Membership.school_id == school_id, Membership.role == "teacher")):
                    raise FamilyError(409, "%s is already a teacher here." % email)
            seen.add(key)
            res["status"] = "invite"
        except FamilyError as e:
            res["errors"].append(e.message)
        counts[res["status"]] += 1
        rows.append(res)
    return dict(sent=send, counts=counts, total=len(rows), rows=rows)
