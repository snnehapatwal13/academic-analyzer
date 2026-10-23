"""The teacher workspace's aggregated screens. Teachers and admins; a teacher sees only the classes and sections they teach. Served under /api/v1 only."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.deps import Ctx, get_session, staff_only
from app.models import Class
from app.scope import require_class
from app.services import dashboard as svc

router = APIRouter(prefix="/workspace", tags=["workspace"])


def _class(session: Session, ctx: Ctx, class_id: int) -> Class:
    c = session.get(Class, class_id)
    if c is None or c.school_id != ctx.school_id:
        raise HTTPException(404, "Class not found")
    require_class(session, ctx, class_id)
    return c


@router.get("/classes/{class_id}/dashboard")
def dashboard(class_id: int, section: Optional[str] = None, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Cards, risk by subject, who needs attention, the schedule, recent activity, the class trend and the weakest topics, for one class (or one section of it)."""
    _class(session, ctx, class_id)
    return svc.dashboard(session, ctx, class_id, section)
