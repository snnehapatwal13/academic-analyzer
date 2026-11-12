"""Who is calling, and what they may ask for.

Identity comes from the signed access token (cookie `access_token` or `Authorization: Bearer`). The token names the user,
the school the session is working in and the role; every request re-checks that the membership is still active, so removing
someone takes effect immediately. Every query below the API is filtered by that school_id.

For local work with the v1 prototype UI only: when AUTH_ALLOW_HEADER_STUB=1 and there is no token, the old X-Role / X-School-Id
headers are accepted. It is off by default and must never be on in production.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import FrozenSet, Iterator, Optional

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app import rls
from app import security as sec
from app.db import get_engine, init_db
from app.models import Guardian, Membership, User

STAFF = ("teacher", "admin")
UNSAFE = ("POST", "PUT", "PATCH", "DELETE")
_SessionLocal: Optional[sessionmaker] = None


@dataclass
class Ctx:
    school_id: int
    role: str                              # teacher / admin / student / parent  (admin = school administrator)
    user: str                              # display name
    student_id: Optional[int] = None       # the student this call is about: a student's own record, or the parent's chosen child
    user_id: Optional[int] = None
    email: Optional[str] = None
    child_ids: FrozenSet[int] = field(default_factory=frozenset)    # every student a parent may see
    is_super_admin: bool = False

    @property
    def is_staff(self) -> bool:
        return self.role in STAFF


def get_session(request: Request) -> Iterator[Session]:
    global _SessionLocal
    engine = get_engine()
    if _SessionLocal is None or _SessionLocal.kw.get("bind") is not engine:
        init_db(engine)
        _SessionLocal = sessionmaker(engine, expire_on_commit=False)
    session = _SessionLocal()
    request.scope.setdefault("db_sessions", []).append(session)       # CommitBeforeResponse saves it before a successful response goes out
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def stub_allowed() -> bool:
    return os.environ.get("AUTH_ALLOW_HEADER_STUB") == "1"


def _token_from(request: Request) -> tuple:
    h = request.headers.get("authorization", "")
    if h.lower().startswith("bearer "):
        return h[7:].strip(), False
    c = request.cookies.get("access_token")
    return (c, True) if c else (None, False)


def require_csrf_header(request: Request) -> None:
    """Cookie-authenticated writes must come from our own front end: browsers will not add this header to a cross-site form post."""
    if request.method in UNSAFE and request.headers.get("x-requested-with") != "fetch":
        raise HTTPException(403, "Missing X-Requested-With header.")


def current_user(request: Request, session: Session = Depends(get_session)) -> Optional[User]:
    token, from_cookie = _token_from(request)
    claims = sec.read_access_token(token) if token else None
    if not claims:
        return None
    if from_cookie:
        require_csrf_header(request)
    user = session.get(User, int(claims["sub"]))
    return user if user is not None and user.status == "active" else None


def _get_ctx(request: Request, session: Session = Depends(get_session), x_school_id: Optional[int] = Header(None), x_role: Optional[str] = Header(None),
            x_user: Optional[str] = Header(None), x_student_id: Optional[int] = Header(None)) -> Ctx:
    token, from_cookie = _token_from(request)
    claims = sec.read_access_token(token) if token else None
    if claims is None:
        if token:
            raise HTTPException(401, "Your session has expired. Please sign in again.")
        if stub_allowed():
            return _stub_ctx(x_school_id, x_role, x_user, x_student_id)
        raise HTTPException(401, "Sign in to continue.")
    if from_cookie:
        require_csrf_header(request)
    user = session.get(User, int(claims["sub"]))
    if user is None or user.status != "active":
        raise HTTPException(401, "Your account is not active.")
    school_id, role = claims.get("sid"), claims["role"]
    if role == "super_admin":
        if not user.is_super_admin:
            raise HTTPException(401, "Your access has changed. Please sign in again.")
        if school_id is None:
            raise HTTPException(403, "Choose a school first.")
        return Ctx(school_id, "admin", user.name, None, user.user_id, user.email, frozenset(), True)
    m = session.scalar(select(Membership).where(Membership.user_id == user.user_id, Membership.school_id == school_id, Membership.role == role,
                                                Membership.status == "active"))
    if m is None:
        raise HTTPException(401, "Your access has changed. Please sign in again.")
    ctx_role = "admin" if role == "school_admin" else role
    children: FrozenSet[int] = frozenset()
    student_id = None
    if role == "student":
        student_id = m.student_id
    elif role == "parent":
        children = frozenset(session.scalars(select(Guardian.student_id).where(Guardian.user_id == user.user_id, Guardian.school_id == school_id)))
        if x_student_id is not None:
            if x_student_id not in children:
                raise HTTPException(403, "That child is not linked to your account.")
            student_id = x_student_id
        elif len(children) == 1:
            student_id = next(iter(children))
    return Ctx(school_id, ctx_role, user.name, student_id, user.user_id, user.email, children)


def get_ctx(request: Request, session: Session = Depends(get_session), x_school_id: Optional[int] = Header(None), x_role: Optional[str] = Header(None),
            x_user: Optional[str] = Header(None), x_student_id: Optional[int] = Header(None)) -> Ctx:
    """Who is asking, and for which school. Also tells the database (row-level security on PostgreSQL) which school this request may see."""
    ctx = _get_ctx(request, session, x_school_id, x_role, x_user, x_student_id)
    rls.bind(session, ctx.school_id)
    return ctx


def _stub_ctx(x_school_id, x_role, x_user, x_student_id) -> Ctx:
    role = (x_role or "teacher").lower()
    if role not in ("student", "parent", "teacher", "admin"):
        raise HTTPException(400, "Unknown role %r" % role)
    school = x_school_id if x_school_id is not None else int(os.environ.get("DEFAULT_SCHOOL_ID", "1"))
    if role in ("student", "parent") and x_student_id is None:
        raise HTTPException(400, "X-Student-Id is required for the student and parent roles")
    return Ctx(school, role, x_user or "Kavita Rao", x_student_id, child_ids=frozenset([x_student_id] if role == "parent" and x_student_id else []))


def platform_only(request: Request, session: Session = Depends(get_session)) -> User:
    """Platform-level calls (creating schools). Only a super admin may call these, and they are not tied to any one school."""
    token, from_cookie = _token_from(request)
    claims = sec.read_access_token(token) if token else None
    if claims is None:
        raise HTTPException(401, "Sign in to continue.")
    if from_cookie:
        require_csrf_header(request)
    user = session.get(User, int(claims["sub"]))
    if user is None or user.status != "active":
        raise HTTPException(401, "Your account is not active.")
    if claims["role"] != "super_admin" or not user.is_super_admin:
        raise HTTPException(403, "Platform owners only")
    return user


def staff_only(ctx: Ctx = Depends(get_ctx)) -> Ctx:
    if not ctx.is_staff:
        raise HTTPException(403, "Teachers and admins only")
    return ctx


def admin_only(ctx: Ctx = Depends(get_ctx)) -> Ctx:
    if ctx.role != "admin":
        raise HTTPException(403, "Admins only")
    return ctx


def can_view_student(ctx: Ctx, student_id: int) -> None:
    """Staff see anyone in their school (school_id filters do the rest). A student sees only themselves; a parent only their children."""
    if ctx.is_staff:
        return
    if ctx.role == "parent" and student_id in ctx.child_ids:
        return
    if ctx.role == "student" and ctx.student_id == student_id:
        return
    raise HTTPException(403, "You can only see your own record")
