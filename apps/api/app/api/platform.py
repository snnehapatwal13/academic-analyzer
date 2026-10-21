"""Platform owner (super admin) endpoints: boards, schools. Served under /api/v1 only."""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import get_session, platform_only
from app.models import User
from app.services import schools as svc

router = APIRouter(prefix="/platform", tags=["platform"])


@router.get("/boards")
def boards(_: User = Depends(platform_only)):
    return svc.board_info()


@router.get("/schools")
def schools(q: Optional[str] = None, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
            _: User = Depends(platform_only), session: Session = Depends(get_session)):
    return svc.list_schools(session, q, page, page_size)


class SchoolIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    board: str = Field(max_length=50)
    academic_year_start: date = Field(description="first day of the school year, e.g. 2026-04-01")
    admin_name: str = Field(min_length=1, max_length=200)
    admin_email: str = Field(max_length=254)


@router.post("/schools", status_code=201)
def create_school(body: SchoolIn, user: User = Depends(platform_only), session: Session = Depends(get_session)):
    """Creates the school, copies the board's subject/topic template into it and emails the first admin an invitation."""
    try:
        school, n_grades = svc.create_school(session, user, body.name, body.board, body.academic_year_start, body.admin_name, body.admin_email)
    except svc.SchoolError as e:
        raise HTTPException(e.status, e.message)
    return dict(id=school.school_id, name=school.name, board=school.board, academic_year=svc.academic_year_label(school.academic_year_start),
                classes_created=n_grades, admin_invited=body.admin_email.strip().lower())
