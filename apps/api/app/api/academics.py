"""Academic years, classes and sections. Staff may read; only the school admin may change. Served under /api/v1 only."""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import Ctx, admin_only, get_session, staff_only
from app.scope import class_ids, require_class
from app.services import academics as svc

router = APIRouter(prefix="/academics", tags=["academics"])


def _guard(fn):
    try:
        return fn()
    except svc.AcademicsError as e:
        raise HTTPException(e.status, e.message)


# -------------------------------------------------------------------- years
class YearIn(BaseModel):
    label: str = Field(max_length=20, description="for example 2026-27")
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    make_current: bool = False


class YearPatch(BaseModel):
    label: Optional[str] = Field(None, max_length=20)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_current: Optional[bool] = None


@router.get("/years")
def years(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.list_years(session, ctx.school_id)


@router.post("/years", status_code=201)
def add_year(b: YearIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    y = _guard(lambda: svc.create_year(session, ctx.school_id, b.label, b.start_date, b.end_date, b.make_current))
    return svc.year_json(session, y)


@router.patch("/years/{year_id}")
def edit_year(year_id: int, b: YearPatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    y = _guard(lambda: svc.update_year(session, ctx.school_id, year_id, b.label, b.start_date, b.end_date, b.is_current))
    return svc.year_json(session, y)


@router.delete("/years/{year_id}")
def remove_year(year_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_year(session, ctx.school_id, year_id))
    return dict(deleted=year_id)


# ------------------------------------------------------------------ classes
class ClassIn(BaseModel):
    grade: int
    academic_year: str = Field(max_length=20)
    from_template: bool = Field(False, description="copy the board's ready-made subjects and topics for this grade")


@router.get("/classes")
def classes(year: Optional[str] = None, q: Optional[str] = None, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
            ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.list_classes(session, ctx.school_id, year, q, page, page_size, class_ids(session, ctx))


@router.post("/classes", status_code=201)
def add_class(b: ClassIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    c = _guard(lambda: svc.create_class(session, ctx.school_id, b.grade, b.academic_year, b.from_template))
    return svc.class_json(session, c)


@router.delete("/classes/{class_id}")
def remove_class(class_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_class(session, ctx.school_id, class_id))
    return dict(deleted=class_id)


# ----------------------------------------------------------------- sections
class SectionIn(BaseModel):
    name: str = Field(max_length=20)


@router.get("/classes/{class_id}/sections")
def sections(class_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    require_class(session, ctx, class_id)
    return _guard(lambda: svc.list_sections(session, ctx.school_id, class_id))


@router.post("/classes/{class_id}/sections", status_code=201)
def add_section(class_id: int, b: SectionIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    s = _guard(lambda: svc.add_section(session, ctx.school_id, class_id, b.name))
    return dict(id=s.section_id, name=s.name, students=0)


@router.delete("/sections/{section_id}")
def remove_section(section_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_section(session, ctx.school_id, section_id))
    return dict(deleted=section_id)
