"""Students and enrolments, with CSV import. Staff read; the school admin changes. Served under /api/v1 only."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import Ctx, admin_only, get_session, staff_only
from app.scope import allowed_student_ids, require_class
from app.services import assignments as asg
from app.services import family as fam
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
    if class_id:
        require_class(session, ctx, class_id)
    return svc.list_students(session, ctx.school_id, class_id, section, year, status, q, page, page_size, allowed_student_ids(session, ctx))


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


# ----------------------------------------------- student logins, parents, bulk invites
def _guard_fam(fn):
    try:
        return fn()
    except fam.FamilyError as e:
        raise HTTPException(e.status, e.message)


def _inviter(ctx: Ctx, session: Session):
    from app.models import User
    return session.get(User, ctx.user_id) if ctx.user_id else None


@router.get("/students/{student_id}/access")
def student_access(student_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """The student's login status, linked parents, and invitations still waiting."""
    return _guard_fam(lambda: fam.access(session, ctx.school_id, student_id))


class LoginInviteIn(BaseModel):
    email: str = Field(max_length=254)
    name: str = Field("", max_length=200)


@router.post("/students/{student_id}/login", status_code=201)
def invite_student(student_id: int, b: LoginInviteIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    return _guard_fam(lambda: fam.invite_student_login(session, ctx.school_id, _inviter(ctx, session), student_id, b.email, b.name))


class GuardianIn(BaseModel):
    email: str = Field(max_length=254)
    name: str = Field("", max_length=200)
    relationship: Optional[str] = Field(None, max_length=30, description="mother, father, guardian or other")


@router.post("/students/{student_id}/guardians", status_code=201)
def add_guardian(student_id: int, b: GuardianIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Links a parent to the student. Someone who is already a parent in this school is linked at once; anyone else is invited."""
    return _guard_fam(lambda: fam.add_guardian(session, ctx.school_id, _inviter(ctx, session), student_id, b.email, b.name, b.relationship))


@router.delete("/guardians/{guardian_id}")
def remove_guardian(guardian_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard_fam(lambda: fam.remove_guardian(session, ctx.school_id, guardian_id))
    return dict(deleted=guardian_id)


@router.delete("/invitations/{invitation_id}")
def cancel_invitation(invitation_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _guard_fam(lambda: fam.revoke_invitation(session, ctx.school_id, invitation_id))
    return dict(cancelled=invitation_id)


@router.get("/invitations/template", response_class=PlainTextResponse)
def invitations_template(ctx: Ctx = Depends(admin_only)):
    return PlainTextResponse(fam.TEMPLATE, media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="invitations-template.csv"'})


@router.post("/invitations/import/preview")
def invitations_preview(b: ImportIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Checks every row and sends nothing."""
    out = _guard_fam(lambda: fam.run_bulk(session, ctx.school_id, _inviter(ctx, session), b.csv, send=False))
    session.rollback()
    return out


@router.post("/invitations/import/send")
def invitations_send(b: ImportIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Sends an invitation (or links an existing parent) for every valid row; invalid rows are skipped and reported."""
    return _guard_fam(lambda: fam.run_bulk(session, ctx.school_id, _inviter(ctx, session), b.csv, send=True))
