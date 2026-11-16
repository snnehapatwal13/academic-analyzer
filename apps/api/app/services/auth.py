"""Accounts, sessions, invitations and password reset.

Rules this module enforces:
- A wrong email and a wrong password look identical to the caller (no account probing).
- Five failed sign-ins lock the account for 15 minutes.
- Refresh tokens rotate on every use; reusing an old one revokes the whole session family.
- Invitation and reset links are single use, expire, and are stored only as hashes.
"""
from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import List, Optional, Tuple

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app import security as sec
from app.models import AuditLog, Guardian, Invitation, Membership, PasswordReset, RefreshToken, School, Student, User
from app.services import mailer

MAX_FAILED = 5
LOCK_MINUTES = 15
ROLES = ("school_admin", "teacher", "student", "parent")
ROLE_LABEL = {"school_admin": "school administrator", "teacher": "teacher", "student": "student", "parent": "parent"}


class AuthError(Exception):
    """Carries an HTTP status and a message that is safe to show to the user."""
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


@dataclass
class Session_:
    access: str
    refresh: str
    user: User
    school_id: Optional[int]
    role: str


def audit(session: Session, action: str, user: Optional[User] = None, school_id: Optional[int] = None, status: Optional[int] = None,
          detail: Optional[dict] = None, actor: Optional[str] = None) -> None:
    session.add(AuditLog(school_id=school_id, user_id=user.user_id if user else None, actor=actor or (user.email if user else None),
                         action=action, status=status, detail=detail))


def _now() -> datetime:
    return datetime.utcnow()


def memberships_of(session: Session, user_id: int) -> List[Membership]:
    return list(session.scalars(select(Membership).where(Membership.user_id == user_id, Membership.status == "active").order_by(Membership.membership_id)))


def _pick_membership(session: Session, user: User, school_id: Optional[int]) -> Optional[Membership]:
    ms = memberships_of(session, user.user_id)
    if school_id is not None:
        return next((m for m in ms if m.school_id == school_id), None)
    return ms[0] if ms else None


# --------------------------------------------------------------------- sessions
def _issue(session: Session, user: User, school_id: Optional[int], role: str, device: Optional[str], family: Optional[str] = None) -> Session_:
    raw = sec.new_token()
    session.add(RefreshToken(user_id=user.user_id, family=family or secrets.token_hex(12), token_hash=sec.hash_token(raw), school_id=school_id or 0,
                             device=(device or "")[:200] or None, expires_at=_now() + timedelta(days=sec.REFRESH_DAYS)))
    return Session_(sec.make_access_token(user.user_id, school_id, role), raw, user, school_id, role)


def login(session: Session, email: str, password: str, device: Optional[str] = None, school_id: Optional[int] = None) -> Session_:
    bad = AuthError(401, "Incorrect email or password.")
    user = session.scalar(select(User).where(User.email == sec.normalise_email(email)))
    if user is None:
        sec.verify_password(password, None)                       # keep the timing similar to a real check
        audit(session, "auth.login_failed", actor=email[:200], status=401, detail={"reason": "unknown email"})
        raise bad
    if user.locked_until and user.locked_until > _now():
        audit(session, "auth.login_locked", user, status=423)
        session.commit()
        raise AuthError(423, "Too many failed attempts. Try again in a few minutes or reset your password.")
    if user.status != "active" or not sec.verify_password(password, user.password_hash):
        user.failed_logins += 1
        if user.failed_logins >= MAX_FAILED:
            user.locked_until, user.failed_logins = _now() + timedelta(minutes=LOCK_MINUTES), 0
            audit(session, "auth.locked", user, status=423)
        audit(session, "auth.login_failed", user, status=401)
        session.commit()                                           # the failure count must survive the 401
        raise bad
    user.failed_logins, user.locked_until, user.last_login_at = 0, None, _now()
    if user.is_super_admin and school_id is None:
        s = _issue(session, user, None, "super_admin", device)
    else:
        m = _pick_membership(session, user, school_id)
        if m is None:
            audit(session, "auth.login_no_membership", user, status=403)
            session.commit()
            raise AuthError(403, "Your account is not linked to a school yet. Ask your school administrator.")
        s = _issue(session, user, m.school_id, m.role, device)
    audit(session, "auth.login", user, s.school_id, 200)
    return s


def refresh(session: Session, raw: Optional[str], device: Optional[str] = None) -> Session_:
    if not raw:
        raise AuthError(401, "Your session has ended. Please sign in again.")
    tok = session.scalar(select(RefreshToken).where(RefreshToken.token_hash == sec.hash_token(raw)))
    if tok is None:
        raise AuthError(401, "Your session has ended. Please sign in again.")
    if tok.revoked_at is not None:
        if tok.replaced:                                           # an already-rotated token came back: assume it was stolen
            session.execute(update(RefreshToken).where(RefreshToken.family == tok.family, RefreshToken.revoked_at.is_(None)).values(revoked_at=_now()))
            audit(session, "auth.refresh_reuse", user_id_stub(session, tok.user_id), tok.school_id or None, 401, {"family": tok.family})
            session.commit()
        raise AuthError(401, "Your session has ended. Please sign in again.")
    if tok.expires_at < _now():
        raise AuthError(401, "Your session has ended. Please sign in again.")
    user = session.get(User, tok.user_id)
    if user is None or user.status != "active":
        raise AuthError(401, "Your session has ended. Please sign in again.")
    school_id = tok.school_id or None
    role = "super_admin" if (user.is_super_admin and (school_id is None or _pick_membership(session, user, school_id) is None)) else None
    if role is None:
        m = _pick_membership(session, user, school_id)
        if m is None:
            raise AuthError(401, "Your access has changed. Please sign in again.")
        role = m.role
    tok.revoked_at, tok.replaced = _now(), True
    return _issue(session, user, school_id, role, device or tok.device, tok.family)


def user_id_stub(session: Session, user_id: int) -> Optional[User]:
    return session.get(User, user_id)


def logout(session: Session, raw: Optional[str]) -> None:
    if not raw:
        return
    tok = session.scalar(select(RefreshToken).where(RefreshToken.token_hash == sec.hash_token(raw)))
    if tok:
        session.execute(update(RefreshToken).where(RefreshToken.family == tok.family, RefreshToken.revoked_at.is_(None)).values(revoked_at=_now()))
        audit(session, "auth.logout", session.get(User, tok.user_id), tok.school_id or None, 200)


def logout_all(session: Session, user: User) -> None:
    session.execute(update(RefreshToken).where(RefreshToken.user_id == user.user_id, RefreshToken.revoked_at.is_(None)).values(revoked_at=_now()))
    audit(session, "auth.logout_all", user, status=200)


def switch_school(session: Session, user: User, raw_refresh: Optional[str], school_id: Optional[int]) -> Session_:
    """Move this device's session into another school the user belongs to (new access token, rotated refresh token).

    A platform owner may also open any school as its admin, and pass school_id=None to go back to the platform."""
    owner_view = user.is_super_admin and (school_id is None or _pick_membership(session, user, school_id) is None)
    if owner_view:
        if school_id is not None and session.get(School, school_id) is None:
            raise AuthError(404, "School not found.")
        role = "super_admin"
    else:
        m = _pick_membership(session, user, school_id) if school_id is not None else None
        if m is None:
            raise AuthError(403, "You do not belong to that school.")
        school_id, role = m.school_id, m.role
    tok = session.scalar(select(RefreshToken).where(RefreshToken.token_hash == sec.hash_token(raw_refresh or "")))
    if tok is None or tok.revoked_at is not None or tok.user_id != user.user_id:
        raise AuthError(401, "Your session has ended. Please sign in again.")
    tok.revoked_at, tok.replaced = _now(), True
    s = _issue(session, user, school_id, role, tok.device, tok.family)
    audit(session, "auth.owner_open_school" if owner_view and school_id is not None else "auth.switch_school", user, school_id, 200)
    return s


# ------------------------------------------------------------------ invitations
def invite(session: Session, school_id: int, inviter: Optional[User], email: str, name: str, role: str, student_id: Optional[int] = None,
           relationship: Optional[str] = None) -> Tuple[Invitation, str]:
    if role not in ROLES:
        raise AuthError(422, "Role must be one of: %s." % ", ".join(ROLES))
    email = sec.normalise_email(email)
    if "@" not in email or "." not in email.split("@")[-1]:
        raise AuthError(422, "Enter a valid email address.")
    school = session.get(School, school_id)
    if school is None:
        raise AuthError(404, "School not found.")
    stu = None
    if role in ("student", "parent"):
        if student_id is None:
            raise AuthError(422, "Choose the student this %s account belongs to." % role)
        stu = session.get(Student, student_id)
        if stu is None or stu.school_id != school_id:
            raise AuthError(404, "Student not found.")
    else:
        student_id = None
    existing = session.scalar(select(User).where(User.email == email))
    has_role = existing and session.scalar(select(Membership).where(Membership.user_id == existing.user_id, Membership.school_id == school_id, Membership.role == role))
    if has_role and role != "parent":
        raise AuthError(409, "%s already has the %s role in this school." % (email, ROLE_LABEL[role]))
    if has_role and session.scalar(select(Guardian).where(Guardian.user_id == existing.user_id, Guardian.student_id == student_id)):
        raise AuthError(409, "%s is already linked to this student as a parent." % email)       # a parent may be invited again for ANOTHER child
    # a newer invitation replaces an open one for the same person, role and student (a parent invited for two children keeps both)
    same_student = Invitation.student_id == student_id if student_id is not None else Invitation.student_id.is_(None)
    session.execute(update(Invitation).where(Invitation.school_id == school_id, Invitation.email == email, Invitation.role == role, same_student,
                                             Invitation.accepted_at.is_(None), Invitation.revoked_at.is_(None)).values(revoked_at=_now()))
    raw = sec.new_token()
    inv = Invitation(school_id=school_id, email=email, name=name.strip() or email, role=role, student_id=student_id, token_hash=sec.hash_token(raw),
                     invited_by=inviter.user_id if inviter else None, relationship=relationship, expires_at=_now() + timedelta(days=sec.INVITE_DAYS))
    session.add(inv)
    session.flush()
    link = "%s/invite/%s" % (mailer.web_url(), raw)
    who = ROLE_LABEL[role] + (" of %s" % stu.name if role == "parent" else "")
    mailer.send(email, "You are invited to %s on Academic Intelligence" % school.name,
                "Hello %s,\n\nYou have been invited to %s as a %s.\nSet your password and sign in here (the link works once and expires in %d days):\n\n%s\n\n"
                "If you were not expecting this, ignore this email.\n" % (inv.name, school.name, who, sec.INVITE_DAYS, link))
    audit(session, "invitation.sent", inviter, school_id, 201, {"email": email, "role": role})
    return inv, raw


def _open_invitation(session: Session, raw: str) -> Invitation:
    inv = session.scalar(select(Invitation).where(Invitation.token_hash == sec.hash_token(raw)))
    if inv is None or inv.revoked_at is not None:
        raise AuthError(404, "This invitation link is not valid.")
    if inv.accepted_at is not None:
        raise AuthError(410, "This invitation was already used. Sign in instead.")
    if inv.expires_at < _now():
        raise AuthError(410, "This invitation has expired. Ask your school administrator to send a new one.")
    return inv


def invitation_info(session: Session, raw: str) -> dict:
    inv = _open_invitation(session, raw)
    school = session.get(School, inv.school_id)
    has_account = session.scalar(select(User).where(User.email == inv.email, User.password_hash.is_not(None))) is not None
    return dict(email=inv.email, name=inv.name, role=inv.role, school=school.name, has_account=has_account)


def accept_invitation(session: Session, raw: str, password: Optional[str], device: Optional[str] = None) -> Session_:
    inv = _open_invitation(session, raw)
    user = session.scalar(select(User).where(User.email == inv.email))
    if user is None or not user.password_hash:
        problem = sec.password_problem(password or "")
        if problem:
            raise AuthError(422, problem)
        if user is None:
            user = User(email=inv.email, name=inv.name, status="active")
            session.add(user)
        user.password_hash = sec.hash_password(password or "")
        user.status = "active"
        session.flush()
    elif user.status != "active":
        raise AuthError(403, "This account is disabled. Contact your school administrator.")
    # an existing account keeps its password; accepting only adds the new membership
    m = session.scalar(select(Membership).where(Membership.user_id == user.user_id, Membership.school_id == inv.school_id, Membership.role == inv.role))
    if m is None:
        session.add(Membership(school_id=inv.school_id, user_id=user.user_id, role=inv.role, student_id=inv.student_id if inv.role == "student" else None))
    else:
        m.status = "active"
    if inv.role == "parent" and inv.student_id and not session.scalar(select(Guardian).where(Guardian.user_id == user.user_id, Guardian.student_id == inv.student_id)):
        session.add(Guardian(school_id=inv.school_id, user_id=user.user_id, student_id=inv.student_id, relationship=inv.relationship))
    inv.accepted_at = _now()
    session.flush()
    audit(session, "invitation.accepted", user, inv.school_id, 200, {"role": inv.role})
    user.last_login_at = _now()
    return _issue(session, user, inv.school_id, inv.role, device)


# --------------------------------------------------------------- password reset
def forgot_password(session: Session, email: str) -> None:
    """Always returns normally: the caller must not learn whether the address has an account."""
    user = session.scalar(select(User).where(User.email == sec.normalise_email(email)))
    if user is None or user.status != "active" or not user.password_hash:
        return
    session.execute(update(PasswordReset).where(PasswordReset.user_id == user.user_id, PasswordReset.used_at.is_(None)).values(used_at=_now()))
    raw = sec.new_token()
    session.add(PasswordReset(user_id=user.user_id, token_hash=sec.hash_token(raw), expires_at=_now() + timedelta(minutes=sec.RESET_MINUTES)))
    mailer.send(user.email, "Reset your Academic Intelligence password",
                "Hello %s,\n\nUse this link within %d minutes to choose a new password:\n\n%s/reset-password/%s\n\n"
                "If you did not ask for this, ignore this email; your password has not changed.\n" % (user.name, sec.RESET_MINUTES, mailer.web_url(), raw))
    audit(session, "auth.forgot_password", user, status=202)


def reset_password(session: Session, raw: str, new_password: str) -> None:
    pr = session.scalar(select(PasswordReset).where(PasswordReset.token_hash == sec.hash_token(raw)))
    if pr is None or pr.used_at is not None or pr.expires_at < _now():
        raise AuthError(410, "This reset link is not valid any more. Ask for a new one.")
    problem = sec.password_problem(new_password)
    if problem:
        raise AuthError(422, problem)
    user = session.get(User, pr.user_id)
    user.password_hash, user.failed_logins, user.locked_until = sec.hash_password(new_password), 0, None
    pr.used_at = _now()
    session.execute(update(RefreshToken).where(RefreshToken.user_id == user.user_id, RefreshToken.revoked_at.is_(None)).values(revoked_at=_now()))   # sign out everywhere
    audit(session, "auth.password_reset", user, status=200)


def change_password(session: Session, user: User, current: str, new_password: str) -> None:
    if not sec.verify_password(current, user.password_hash):
        raise AuthError(403, "Your current password is not correct.")
    problem = sec.password_problem(new_password)
    if problem:
        raise AuthError(422, problem)
    user.password_hash = sec.hash_password(new_password)
    audit(session, "auth.password_changed", user, status=200)
