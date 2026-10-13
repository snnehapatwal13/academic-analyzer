"""Request context: who is calling and which school they belong to.

In production the Node.js backend authenticates the user and proxies /analytics/* with a JWT carrying school_id.
Locally the same facts arrive as headers (X-School-Id, X-Role, X-User, X-Student-Id), defaulting to the demo teacher.
Every query below the API is filtered by school_id; this module only decides what the caller may ask for.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Iterator, Optional

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.db import get_engine, init_db
from sqlalchemy.orm import sessionmaker

STAFF = ("teacher", "admin")
_SessionLocal: Optional[sessionmaker] = None


@dataclass
class Ctx:
    school_id: int
    role: str
    user: str
    student_id: Optional[int] = None

    @property
    def is_staff(self) -> bool:
        return self.role in STAFF


def get_session() -> Iterator[Session]:
    global _SessionLocal
    engine = get_engine()
    if _SessionLocal is None or _SessionLocal.kw.get("bind") is not engine:
        init_db(engine)
        _SessionLocal = sessionmaker(engine, expire_on_commit=False)
    session = _SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def get_ctx(x_school_id: Optional[int] = Header(None), x_role: Optional[str] = Header(None), x_user: Optional[str] = Header(None),
            x_student_id: Optional[int] = Header(None)) -> Ctx:
    role = (x_role or "teacher").lower()
    if role not in ("student", "parent", "teacher", "admin"):
        raise HTTPException(400, "Unknown role %r" % role)
    school = x_school_id if x_school_id is not None else int(os.environ.get("DEFAULT_SCHOOL_ID", "1"))
    if role in ("student", "parent") and x_student_id is None:
        raise HTTPException(400, "X-Student-Id is required for the student and parent roles")
    return Ctx(school, role, x_user or "Kavita Rao", x_student_id)


def staff_only(ctx: Ctx = Depends(get_ctx)) -> Ctx:
    if not ctx.is_staff:
        raise HTTPException(403, "Teachers and admins only")
    return ctx


def admin_only(ctx: Ctx = Depends(get_ctx)) -> Ctx:
    if ctx.role != "admin":
        raise HTTPException(403, "Admins only")
    return ctx


def can_view_student(ctx: Ctx, student_id: int) -> None:
    """Students and parents see only their own record; staff see anyone in their school (school_id filters do the rest)."""
    if not ctx.is_staff and ctx.student_id != student_id:
        raise HTTPException(403, "You can only see your own record")
