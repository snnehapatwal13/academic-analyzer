"""In-app notifications: list, mark as read."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.deps import Ctx, get_ctx, get_session
from app.models import Notification

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(unread_only: bool = False, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                       ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    if not ctx.user_id:
        raise HTTPException(401)
    stmt = select(Notification).where(Notification.school_id == ctx.school_id, Notification.user_id == ctx.user_id)
    if unread_only:
        stmt = stmt.where(Notification.read == False)  # noqa: E712
    from sqlalchemy import func
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    unread = session.scalar(
        select(func.count()).select_from(
            select(Notification).where(Notification.school_id == ctx.school_id, Notification.user_id == ctx.user_id,
                                       Notification.read == False).subquery()  # noqa: E712
        )
    )
    rows = session.scalars(stmt.order_by(Notification.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return dict(total=total, unread=unread, items=[
        dict(id=n.notification_id, kind=n.kind, title=n.title, body=n.body,
             entity_type=n.entity_type, entity_id=n.entity_id,
             read=n.read, created_at=n.created_at.isoformat())
        for n in rows
    ])


@router.patch("/{notification_id}/read")
def mark_read(notification_id: int, ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    if not ctx.user_id:
        raise HTTPException(401)
    n = session.get(Notification, notification_id)
    if not n or n.user_id != ctx.user_id or n.school_id != ctx.school_id:
        raise HTTPException(404)
    n.read = True
    return {"ok": True}


@router.post("/read-all")
def mark_all_read(ctx: Ctx = Depends(get_ctx), session: Session = Depends(get_session)):
    if not ctx.user_id:
        raise HTTPException(401)
    session.execute(
        update(Notification)
        .where(Notification.school_id == ctx.school_id, Notification.user_id == ctx.user_id, Notification.read == False)  # noqa: E712
        .values(read=True)
    )
    return {"ok": True}
