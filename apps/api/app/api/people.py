"""Students and enrolments, with CSV import. Staff read; a teacher may add and edit students in their own classes; the school admin does the rest. Served under /api/v1 only."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.deps import Ctx, admin_only, get_session, staff_only
from app.models import Enrolment, Intervention, Membership, PasswordReset, Recommendation, Score, StudentRequest, User
from app.scope import allowed_student_ids, require_class, require_student, teacher_scope
from app.security import hash_token, new_token, RESET_MINUTES
from app.services import assignments as asg
from app.services import auth as auth_svc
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
    roll_no: Optional[str] = Field(None, max_length=20)


def _teacher_may_add(session: Session, ctx: Ctx, class_id: int, section: Optional[str]) -> None:
    """An administrator may add anywhere. A teacher only to a class they are assigned to, and only to a section they teach."""
    if ctx.role != "teacher":
        return
    scope = teacher_scope(session, ctx)
    allowed = scope.classes.get(class_id, "missing") if scope else "missing"
    if allowed == "missing":
        raise HTTPException(403, "You are not assigned to this class.")
    if allowed is not None and (section or "").strip().lower() not in allowed:
        raise HTTPException(403, "You can add students only to the sections you teach (%s)." % ", ".join(sorted(allowed)))


@router.post("/students", status_code=201)
def add_student(b: StudentIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    _teacher_may_add(session, ctx, b.class_id, b.section)
    s = _guard(lambda: svc.create_student(session, ctx.school_id, b.class_id, b.admission_no, b.name, b.section, b.roll_no))
    auth_svc.audit(session, "student.added", None, ctx.school_id, 201, dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no, by=ctx.user), actor=ctx.email or ctx.user)
    return dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no)


class StudentPatch(BaseModel):
    name: Optional[str] = Field(None, max_length=200)
    admission_no: Optional[str] = Field(None, max_length=50)
    roll_no: Optional[str] = Field(None, max_length=20)


@router.patch("/students/{student_id}")
def edit_student(student_id: int, b: StudentPatch, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    require_student(session, ctx, student_id)                                   # a teacher: only a student in their classes and sections
    s = _guard(lambda: svc.update_student(session, ctx.school_id, student_id, b.name, b.admission_no, b.roll_no))
    auth_svc.audit(session, "student.edited", None, ctx.school_id, 200, dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no, roll_no=b.roll_no, by=ctx.user), actor=ctx.email or ctx.user)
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


class PromoteIn(BaseModel):
    from_class_id: int
    to_class_id: int
    student_ids: Optional[list[int]] = Field(None, description="only these students; leave out to move the whole class")


@router.post("/students/promote")
def promote(b: PromoteIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    return _guard(lambda: svc.promote_students(session, ctx.school_id, b.from_class_id, b.to_class_id, b.student_ids))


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


@router.get("/teachers/import/template", response_class=PlainTextResponse)
def teachers_template(ctx: Ctx = Depends(admin_only)):
    return PlainTextResponse(fam.TEACHER_TEMPLATE, media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="teachers-template.csv"'})


@router.post("/teachers/import/preview")
def teachers_preview(b: ImportIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    out = _guard_fam(lambda: fam.run_bulk_teachers(session, ctx.school_id, _inviter(ctx, session), b.csv, send=False))
    session.rollback()
    return out


@router.post("/teachers/import/send")
def teachers_send(b: ImportIn, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    return _guard_fam(lambda: fam.run_bulk_teachers(session, ctx.school_id, _inviter(ctx, session), b.csv, send=True))


# ----------------------------------------------------------------- M8.1 user management
@router.get("/users")
def list_users(role: Optional[str] = None, q: Optional[str] = None,
               page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
               ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """All members of this school with their status and last-login."""
    stmt = (select(User, Membership)
            .join(Membership, Membership.user_id == User.user_id)
            .where(Membership.school_id == ctx.school_id))
    if role:
        stmt = stmt.where(Membership.role == role)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(User.name.ilike(like), User.email.ilike(like)))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.execute(stmt.order_by(User.name).offset((page - 1) * page_size).limit(page_size)).all()
    now = datetime.utcnow()
    return dict(total=total, items=[
        dict(user_id=u.user_id, name=u.name, email=u.email, role=m.role,
             user_status=u.status, membership_status=m.status, membership_id=m.membership_id,
             locked=bool(u.locked_until and u.locked_until > now),
             locked_until=u.locked_until.isoformat() if u.locked_until else None,
             last_login=u.last_login_at.isoformat() if u.last_login_at else None,
             failed_logins=u.failed_logins)
        for u, m in rows
    ])


def _get_membership(session: Session, user_id: int, school_id: int) -> Membership:
    m = session.scalars(select(Membership).where(Membership.user_id == user_id, Membership.school_id == school_id)).first()
    if not m:
        raise HTTPException(404, "User not found in this school")
    return m


@router.post("/users/{user_id}/deactivate")
def deactivate_user(user_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    if user_id == ctx.user_id:
        raise HTTPException(400, "You cannot deactivate your own account")
    _get_membership(session, user_id, ctx.school_id).status = "disabled"
    return {"ok": True}


@router.post("/users/{user_id}/activate")
def activate_user(user_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _get_membership(session, user_id, ctx.school_id).status = "active"
    return {"ok": True}


@router.post("/users/{user_id}/unlock")
def unlock_user(user_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    _get_membership(session, user_id, ctx.school_id)
    u = session.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found")
    u.locked_until = None
    u.failed_logins = 0
    return {"ok": True}


@router.post("/users/{user_id}/force-reset", status_code=201)
def force_reset(user_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Create a password-reset link for this user. The admin can share it directly if email is not configured."""
    _get_membership(session, user_id, ctx.school_id)
    u = session.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found")
    session.execute(update(PasswordReset).where(PasswordReset.user_id == user_id, PasswordReset.used_at.is_(None))
                    .values(used_at=datetime.utcnow()))
    from datetime import timedelta
    raw = new_token()
    session.add(PasswordReset(user_id=user_id, token_hash=hash_token(raw),
                              expires_at=datetime.utcnow() + timedelta(minutes=RESET_MINUTES)))
    return {"token": raw, "link": f"/reset-password/{raw}"}


# ----------------------------------------------------------------- M10.5 GDPR export / delete
@router.get("/students/{student_id}/export")
def export_student(student_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Export all data held for a student as JSON (admin only)."""
    from app.models import (Assessment, Enrolment, Guardian, Intervention, PerformanceRecord,
                             PredictionRecord, Recommendation, Score, Student, StudentRequest, Membership as Mbr)
    st = session.get(Student, student_id)
    if not st or st.school_id != ctx.school_id:
        raise HTTPException(404)
    enrolments = session.scalars(select(Enrolment).where(Enrolment.student_id == student_id)).all()
    perf = session.scalars(select(PerformanceRecord).where(PerformanceRecord.student_id == student_id, PerformanceRecord.school_id == ctx.school_id)).all()
    preds = session.scalars(select(PredictionRecord).where(PredictionRecord.student_id == student_id, PredictionRecord.school_id == ctx.school_id)).all()
    recs = session.scalars(select(Recommendation).where(Recommendation.student_id == student_id, Recommendation.school_id == ctx.school_id)).all()
    ints = session.scalars(select(Intervention).where(Intervention.student_id == student_id, Intervention.school_id == ctx.school_id)).all()
    reqs = session.scalars(select(StudentRequest).where(StudentRequest.student_id == student_id, StudentRequest.school_id == ctx.school_id)).all()
    scores = session.scalars(select(Score).where(Score.student_id == student_id, Score.school_id == ctx.school_id)).all()
    guardians = session.scalars(select(Guardian).where(Guardian.student_id == student_id, Guardian.school_id == ctx.school_id)).all()
    return dict(
        student=dict(id=st.student_id, name=st.name, admission_no=st.admission_no, erp_ref=st.erp_student_ref),
        enrolments=[dict(class_id=e.class_id, section=e.section, year=e.academic_year, status=e.status) for e in enrolments],
        scores=[dict(id=s.score_id, assessment_id=s.assessment_id, topic_id=s.topic_id, obtained=s.marks_obtained, max=s.max_marks, absent=bool(s.absent_flag)) for s in scores],
        performance=[dict(id=p.perf_id, level=p.level, ref=p.level_ref, pct=p.pct, band=p.band, as_of=p.as_of.isoformat()) for p in perf],
        predictions=[dict(id=p.pred_id, subject_id=p.subject_id, P=p.predicted, low=p.low, high=p.high, risk=p.risk, as_of=p.as_of.isoformat()) for p in preds],
        recommendations=[dict(id=r.rec_id, topic_id=r.topic_id, action=r.action_type, status=r.status, as_of=r.as_of.isoformat()) for r in recs],
        interventions=[dict(id=i.intervention_id, rec_id=i.rec_id, status=i.status, start=i.start_date.isoformat() if i.start_date else None) for i in ints],
        requests=[dict(id=r.request_id, kind=r.kind, message=r.message, status=r.status, at=r.created_at.isoformat()) for r in reqs],
        guardians=[dict(user_id=g.user_id, relationship=g.relationship) for g in guardians],
    )


@router.delete("/students/{student_id}/gdpr-delete", status_code=200)
def gdpr_delete(student_id: int, ctx: Ctx = Depends(admin_only), session: Session = Depends(get_session)):
    """Anonymise all PII for a student (name, admission number, linked login). Marks, scores and analytics
    records are kept for aggregate statistics but carry no identifiable information after this call."""
    from app.models import Guardian, Membership as Mbr, Student
    st = session.get(Student, student_id)
    if not st or st.school_id != ctx.school_id:
        raise HTTPException(404)
    # anonymise the student record
    st.name = "[Removed]"
    st.admission_no = None
    st.erp_student_ref = f"gdpr-{student_id}"
    # disable any user memberships linked to this student
    for m in session.scalars(select(Mbr).where(Mbr.student_id == student_id, Mbr.school_id == ctx.school_id)).all():
        m.status = "disabled"
        # blank the user's name/email if this is their only school
        u = session.get(User, m.user_id)
        if u:
            other = session.scalars(select(Mbr).where(Mbr.user_id == u.user_id, Mbr.membership_id != m.membership_id)).first()
            if not other:
                u.name = "[Removed]"
                u.email = f"gdpr-{u.user_id}@removed.invalid"
    # remove guardian links
    for g in session.scalars(select(Guardian).where(Guardian.student_id == student_id, Guardian.school_id == ctx.school_id)).all():
        session.delete(g)
    return {"ok": True, "student_id": student_id}
