from __future__ import annotations

import os
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import security as sec
from app.deps import Ctx, admin_only, current_user, get_ctx, get_session, require_csrf_header
from app.models import Guardian, Membership, School, Student, User
from app.services import auth as svc

router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE_SECURE = lambda: os.environ.get("COOKIE_SECURE", "0") == "1"


def _fail(e: svc.AuthError):
    raise HTTPException(e.status, e.message)


def _set_cookies(resp: Response, s: svc.Session_) -> None:
    opts = dict(httponly=True, samesite="lax", secure=COOKIE_SECURE(), path="/")
    resp.set_cookie("access_token", s.access, max_age=sec.ACCESS_MINUTES * 60, **opts)
    resp.set_cookie("refresh_token", s.refresh, max_age=sec.REFRESH_DAYS * 86400, **opts)


def _clear_cookies(resp: Response) -> None:
    resp.delete_cookie("access_token", path="/")
    resp.delete_cookie("refresh_token", path="/")


def _device(request: Request) -> str:
    return (request.headers.get("user-agent") or "")[:200]


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)
    school_id: Optional[int] = None


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, session: Session = Depends(get_session)):
    try:
        s = svc.login(session, body.email, body.password, _device(request), body.school_id)
    except svc.AuthError as e:
        _fail(e)
    _set_cookies(response, s)
    return me_payload(session, s.user, s.school_id, s.role)


@router.post("/refresh")
def refresh(request: Request, response: Response, session: Session = Depends(get_session)):
    require_csrf_header(request)
    try:
        s = svc.refresh(session, request.cookies.get("refresh_token"), _device(request))
    except svc.AuthError as e:
        failed = JSONResponse({"detail": e.message}, status_code=e.status)      # an ended session also clears the browser's cookies
        _clear_cookies(failed)
        return failed
    _set_cookies(response, s)
    return me_payload(session, s.user, s.school_id, s.role)


@router.post("/logout")
def logout(request: Request, response: Response, session: Session = Depends(get_session)):
    require_csrf_header(request)
    svc.logout(session, request.cookies.get("refresh_token"))
    _clear_cookies(response)
    return {"ok": True}


@router.post("/logout-all")
def logout_all(request: Request, response: Response, user: Optional[User] = Depends(current_user), session: Session = Depends(get_session)):
    if user is None:
        raise HTTPException(401, "Sign in to continue.")
    svc.logout_all(session, user)
    _clear_cookies(response)
    return {"ok": True}


class SwitchIn(BaseModel):
    school_id: Optional[int] = None        # a platform owner passes null to go back to the platform


@router.post("/switch-school")
def switch_school(body: SwitchIn, request: Request, response: Response, user: Optional[User] = Depends(current_user), session: Session = Depends(get_session)):
    if user is None:
        raise HTTPException(401, "Sign in to continue.")
    try:
        s = svc.switch_school(session, user, request.cookies.get("refresh_token"), body.school_id)
    except svc.AuthError as e:
        _fail(e)
    _set_cookies(response, s)
    return me_payload(session, s.user, s.school_id, s.role)


class EmailIn(BaseModel):
    email: str = Field(max_length=254)


@router.post("/forgot-password", status_code=202)
def forgot_password(body: EmailIn, session: Session = Depends(get_session)):
    svc.forgot_password(session, body.email)
    return {"message": "If that address has an account, a reset link is on its way."}


class ResetIn(BaseModel):
    token: str = Field(max_length=200)
    password: str = Field(max_length=200)


@router.post("/reset-password")
def reset_password(body: ResetIn, session: Session = Depends(get_session)):
    try:
        svc.reset_password(session, body.token, body.password)
    except svc.AuthError as e:
        _fail(e)
    return {"message": "Password changed. Sign in with the new password."}


class ChangePasswordIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


@router.post("/change-password")
def change_password(body: ChangePasswordIn, user: Optional[User] = Depends(current_user), session: Session = Depends(get_session)):
    if user is None:
        raise HTTPException(401, "Sign in to continue.")
    try:
        svc.change_password(session, user, body.current_password, body.new_password)
    except svc.AuthError as e:
        _fail(e)
    return {"message": "Password changed."}


@router.get("/invitation/{token}")
def invitation(token: str, session: Session = Depends(get_session)):
    try:
        return svc.invitation_info(session, token)
    except svc.AuthError as e:
        _fail(e)


class AcceptIn(BaseModel):
    token: str = Field(max_length=200)
    password: Optional[str] = Field(None, max_length=200)


@router.post("/accept-invitation")
def accept_invitation(body: AcceptIn, request: Request, response: Response, session: Session = Depends(get_session)):
    try:
        s = svc.accept_invitation(session, body.token, body.password, _device(request))
    except svc.AuthError as e:
        _fail(e)
    _set_cookies(response, s)
    return me_payload(session, s.user, s.school_id, s.role)


class InviteIn(BaseModel):
    email: str = Field(max_length=254)
    name: str = Field(min_length=1, max_length=200)
    role: str
    student_id: Optional[int] = None


@router.post("/invite", status_code=201)
def invite(body: InviteIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """A school admin invites a teacher, student or parent by email; the link lets them set a password."""
    inviter = session.get(User, ctx.user_id) if ctx.user_id else None
    try:
        inv, _ = svc.invite(session, ctx.school_id, inviter, body.email, body.name, body.role, body.student_id)
    except svc.AuthError as e:
        _fail(e)
    return dict(id=inv.invitation_id, email=inv.email, role=inv.role, expires_at=inv.expires_at.isoformat())


def me_payload(session: Session, user: User, school_id: Optional[int], role: str) -> dict:
    schools = {s.school_id: s.name for s in session.scalars(select(School))}
    ms = svc.memberships_of(session, user.user_id)
    acting = role == "super_admin" and school_id is not None          # a platform owner inside a school: sees it as its admin
    if acting:
        role = "school_admin"
    out = dict(user=dict(id=user.user_id, name=user.name, email=user.email, is_super_admin=user.is_super_admin),
               school_id=school_id, role=role, school=schools.get(school_id),
               memberships=[dict(school_id=m.school_id, school=schools.get(m.school_id), role=m.role) for m in ms],
               children=[], acting_as_owner=acting)
    if role == "parent":
        out["children"] = [dict(id=s.student_id, name=s.name) for s in session.scalars(
            select(Student).join(Guardian, Guardian.student_id == Student.student_id).where(Guardian.user_id == user.user_id, Guardian.school_id == school_id))]
    if role == "student":
        m = next((m for m in ms if m.school_id == school_id and m.role == "student"), None)
        out["student_id"] = m.student_id if m else None
    return out


@router.get("/me")
def me(request: Request, user: Optional[User] = Depends(current_user), session: Session = Depends(get_session)):
    if user is None:
        raise HTTPException(401, "Sign in to continue.")
    from app import security as sec2
    token = request.headers.get("authorization", "")[7:] if request.headers.get("authorization", "").lower().startswith("bearer ") else request.cookies.get("access_token")
    claims = sec2.read_access_token(token)
    return me_payload(session, user, claims.get("sid"), claims["role"])
