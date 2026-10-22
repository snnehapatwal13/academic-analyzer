"""Students and enrolments, with CSV import. Staff read; the school admin changes. Served under /api/v1 only."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import Ctx, admin_only, get_session, staff_only
from app.services import assignments as asg
from app.services import people as svc

router = APIRouter(prefix="/people", tags=["people"])


def _guard(fn):
    try:
        return fn()
    except svc.PeopleError as e:
        raise HTTPException(e.status, e.message)


@router.get("/students")
def students(class_id: Optional[int] = None, section: Optional[str] = None, year: Optional[str] = None,
             status: str = Query("active", pattern="^(active|withdrawn|all)$"), q: Optional[str] = None,
             page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=200),
             ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.list_students(session, ctx.school_id, class_id, section, year, status, q, page, page_size)


class StudentIn(BaseModel):
    class_id: int
    admission_no: str = Field(max_length=50)
    name: str = Field(max_length=200)
    section: Optional[str] = Field(None, max_length=20)


@router.post("/students", status_code=201)
def add_student(b: StudentIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    s = _guard(lambda: svc.create_student(session, ctx.school_id, b.class_id, b.admission_no, b.name, b.section))
    return dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no)


class StudentPatch(BaseModel):
    name: Optional[str] = Field(None, max_length=200)
    admission_no: Optional[str] = Field(None, max_length=50)


@router.patch("/students/{student_id}")
def edit_student(student_id: int, b: StudentPatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    s = _guard(lambda: svc.update_student(session, ctx.school_id, student_id, b.name, b.admission_no))
    return dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no)


@router.delete("/students/{student_id}")
def remove_student(student_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_student(session, ctx.school_id, student_id))
    return dict(deleted=student_id)


class EnrolmentPatch(BaseModel):
    section: Optional[str] = Field(None, max_length=20)
    clear_section: bool = False
    status: Optional[str] = Field(None, description="active or withdrawn")


@router.patch("/enrolments/{enrolment_id}")
def edit_enrolment(enrolment_id: int, b: EnrolmentPatch, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    e = _guard(lambda: svc.update_enrolment(session, ctx.school_id, enrolment_id, b.section, b.clear_section, b.status))
    return dict(enrolment_id=e.enrolment_id, section=e.section, status=e.status)


class ImportIn(BaseModel):
    csv: str = Field(description="the text of the CSV file")


@router.get("/students/import/template", response_class=PlainTextResponse)
def template(ctx: Ctx = Depends(staff_only)):
    return PlainTextResponse(svc.TEMPLATE, media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="students-template.csv"'})


@router.post("/students/import/preview")
def import_preview(b: ImportIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Checks every row and saves nothing."""
    out = _guard(lambda: svc.run_import(session, ctx.school_id, b.csv, commit=False))
    session.rollback()
    return out


@router.post("/students/import/commit")
def import_commit(b: ImportIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Saves every valid row and skips the invalid ones; the report says which."""
    return _guard(lambda: svc.run_import(session, ctx.school_id, b.csv, commit=True))


# ------------------------------------------------------- teachers and assignments
def _guard_asg(fn):
    try:
        return fn()
    except asg.AssignmentError as e:
        raise HTTPException(e.status, e.message)


@router.get("/teachers")
def teachers(ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Active teachers with how many assignments each has, plus teacher invitations still waiting to be accepted."""
    return asg.list_teachers(session, ctx.school_id)


@router.get("/assignments")
def assignments(user_id: Optional[int] = None, class_id: Optional[int] = None, q: Optional[str] = None, page: int = Query(1, ge=1),
                page_size: int = Query(10, ge=1, le=200), ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    return asg.list_assignments(session, ctx.school_id, user_id, class_id, q, page, page_size)


class AssignmentIn(BaseModel):
    user_id: int
    class_id: int
    section_id: Optional[int] = None
    subject_id: Optional[int] = None
    is_class_teacher: bool = False


@router.post("/assignments", status_code=201)
def add_assignment(b: AssignmentIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    return _guard_asg(lambda: asg.create_assignment(session, ctx.school_id, b.user_id, b.class_id, b.section_id, b.subject_id, b.is_class_teacher))


@router.delete("/assignments/{assignment_id}")
def remove_assignment(assignment_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard_asg(lambda: asg.delete_assignment(session, ctx.school_id, assignment_id))
    return dict(deleted=assignment_id)


@router.get("/my-assignments")
def my_assignments(ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """The signed-in teacher's own classes, sections and subjects."""
    return asg.my_assignments(session, ctx.school_id, ctx.user_id) if ctx.user_id else []
