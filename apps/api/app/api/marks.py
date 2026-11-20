"""Assessments created by the school and (later steps) the marks grid, publishing and CSV import. Teachers and admins; served under /api/v1 only.

A teacher is limited to the classes, sections and subjects they are assigned to (see app/scope.py)."""
from __future__ import annotations

from datetime import date as Date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.deps import Ctx, get_session, staff_only
from app.models import Assessment
from app.services import marks as svc
from app.services import notifications as notif_svc
from app.services import sheets
from app.services.jobs import get_runner, recompute_job

router = APIRouter(prefix="/marks", tags=["marks"])


def _guard(fn):
    try:
        return fn()
    except svc.MarksError as e:
        raise HTTPException(e.status, e.message)


class TopicMarks(BaseModel):
    topic_id: int
    marks: float


class AssessmentIn(BaseModel):
    class_id: int
    subject_id: int
    type_id: int
    title: str = Field(max_length=200)
    date: Date
    max_marks: float = Field(gt=0, le=1000)
    sections: Optional[List[str]] = Field(None, description="section names; empty or missing = every section of the class")
    topics: List[TopicMarks] = Field(description="topic marks; they must add up to max_marks")


class AssessmentPatch(BaseModel):
    title: Optional[str] = Field(None, max_length=200)
    date: Optional[Date] = None
    type_id: Optional[int] = None
    max_marks: Optional[float] = Field(None, gt=0, le=1000)
    topics: Optional[List[TopicMarks]] = None
    sections: Optional[List[str]] = None


@router.get("/assessments")
def assessments(class_id: Optional[int] = None, subject_id: Optional[int] = None, status: Optional[str] = Query(None, pattern="^(draft|published)$"),
                q: Optional[str] = None, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=100),
                ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return svc.list_assessments(session, ctx, class_id, subject_id, status, q, page, page_size)


@router.get("/assessments/{assessment_id}")
def assessment(assessment_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    return _guard(lambda: svc.get_assessment(session, ctx, assessment_id))


@router.post("/assessments", status_code=201)
def create(b: AssessmentIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Creates a DRAFT assessment and tags its topics with marks. Nothing counts until it is published."""
    return _guard(lambda: svc.create_assessment(session, ctx, b.class_id, b.subject_id, b.type_id, b.title, b.date, b.max_marks, b.sections,
                                                [(t.topic_id, t.marks) for t in b.topics]))


@router.patch("/assessments/{assessment_id}")
def update(assessment_id: int, b: AssessmentPatch, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    given = b.model_fields_set
    return _guard(lambda: svc.update_assessment(session, ctx, assessment_id, b.title, b.date, b.type_id, b.max_marks,
                                                None if b.topics is None else [(t.topic_id, t.marks) for t in b.topics], b.sections, "sections" in given))


@router.delete("/assessments/{assessment_id}")
def delete(assessment_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    _guard(lambda: svc.delete_assessment(session, ctx, assessment_id))
    return dict(deleted=assessment_id)


# ------------------------------------------------------------------ the marks grid
class CellIn(BaseModel):
    student_id: int
    topic_id: int
    marks: Optional[float] = Field(None, description="null clears the cell")


class AbsentIn(BaseModel):
    student_id: int
    absent: bool


class SheetIn(BaseModel):
    cells: List[CellIn] = Field(default_factory=list)
    absent: List[AbsentIn] = Field(default_factory=list)


@router.get("/assessments/{assessment_id}/sheet")
def get_sheet(assessment_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """The grid: the tagged topics, the students the caller may enter marks for, and the draft marks so far."""
    return _guard(lambda: sheets.get_sheet(session, ctx, assessment_id))


@router.put("/assessments/{assessment_id}/sheet")
def save_sheet(assessment_id: int, b: SheetIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Autosave. Send only what changed. All or nothing: one invalid mark saves nothing and says why."""
    return _guard(lambda: sheets.save_cells(session, ctx, assessment_id, [(c.student_id, c.topic_id, c.marks) for c in b.cells],
                                            [(x.student_id, x.absent) for x in b.absent]))


class CorrectionIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500, description="why the marks are being corrected; kept in the change log")
    cells: List[CellIn] = Field(default_factory=list)
    absent: List[AbsentIn] = Field(default_factory=list)


@router.post("/assessments/{assessment_id}/corrections")
def correct_marks(assessment_id: int, b: CorrectionIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Correct marks of a PUBLISHED assessment. Needs a reason, is written to the audit log with old and new values, and recomputes the students whose marks changed."""
    out = _guard(lambda: sheets.correct_scores(session, ctx, assessment_id, [(c.student_id, c.topic_id, c.marks) for c in b.cells],
                                               [(x.student_id, x.absent) for x in b.absent], b.reason))
    session.commit()                                                          # the corrected scores must be saved before the recompute starts
    sid, ids = ctx.school_id, out["student_ids"]
    job_id = get_runner().enqueue("recompute: marks corrected (assessment %d)" % assessment_id, recompute_job, sid, sid, ids)
    return dict(changed=out["changed"], job_id=job_id)


@router.post("/assessments/{assessment_id}/publish")
def publish(assessment_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Locks the sheet, writes the marks as scores and queues a recompute for the students on it. Poll /jobs/{job_id} to see the predictions update.
    A reassessment sheet also closes the improvement loop at once and returns `loop` (the topic and prediction before and after); `job_id` is then null."""
    out = _guard(lambda: sheets.publish(session, ctx, assessment_id))
    session.commit()                                                          # the scores must be saved before the recompute starts
    sid, ids = ctx.school_id, out.pop("student_ids")
    # notify class teachers that marks were published
    a = session.get(Assessment, assessment_id)
    if a:
        notif_svc.notify_staff_for_class(
            session, sid, a.class_id, "marks_published",
            f"Marks published: {a.title}",
            f"{len(ids)} student(s) affected. Predictions will update shortly.",
            entity_type="assessment", entity_id=assessment_id, send_email=True,
        )
        session.commit()
    if out.get("loop"):                                                      # a reassessment: the student was already recomputed while closing the loop
        return dict(out, job_id=None)
    job_id = get_runner().enqueue("recompute: marks published (assessment %d)" % assessment_id, recompute_job, sid, sid, ids)
    return dict(out, job_id=job_id, loop=None)


# ------------------------------------------------------------- CSV import of marks
class ImportIn(BaseModel):
    csv: str = Field(description="the text of the CSV file: admission_no, one column per topic (header = the topic name), optional absent")


@router.get("/assessments/{assessment_id}/import/template", response_class=PlainTextResponse)
def import_template(assessment_id: int, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Your students and the topic columns, with the marks entered so far: edit it and import it back."""
    text = _guard(lambda: sheets.template_csv(session, ctx, assessment_id))
    return PlainTextResponse(text, media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="marks-template.csv"'})


@router.post("/assessments/{assessment_id}/import/preview")
def import_preview(assessment_id: int, b: ImportIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Checks every row and saves nothing."""
    out = _guard(lambda: sheets.import_marks(session, ctx, assessment_id, b.csv, commit=False))
    session.rollback()
    return out


@router.post("/assessments/{assessment_id}/import/commit")
def import_commit(assessment_id: int, b: ImportIn, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """Saves every valid row as draft marks; invalid rows are skipped and reported. Nothing is published."""
    return _guard(lambda: sheets.import_marks(session, ctx, assessment_id, b.csv, commit=True))
