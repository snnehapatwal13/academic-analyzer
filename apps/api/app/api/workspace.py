"""The teacher workspace's aggregated screens. Teachers and admins; a teacher sees only the classes and sections they teach. Served under /api/v1 only."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.deps import Ctx, get_session, staff_only
from app.models import Class
from app.scope import require_class
from app.services import dashboard as svc
from app.services import reports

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


def _report(session: Session, ctx: Ctx, class_id: int, section: Optional[str], report_id: str) -> dict:
    _class(session, ctx, class_id)
    try:
        return reports.build(session, ctx, class_id, section, report_id)
    except reports.ReportError as e:
        raise HTTPException(e.status, e.message)


@router.get("/reports")
def report_catalogue(ctx: Ctx = Depends(staff_only)):
    """The ten reports a teacher can open or download for a class."""
    return [dict(id=i, name=n, description=d) for i, n, d in reports.CATALOGUE]


@router.get("/classes/{class_id}/reports/{report_id}")
def report(class_id: int, report_id: str, section: Optional[str] = None, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """One report as columns and rows, for the students this person may see in the class (or one section of it)."""
    return _report(session, ctx, class_id, section, report_id)


@router.get("/classes/{class_id}/reports/{report_id}/csv")
def report_csv(class_id: int, report_id: str, section: Optional[str] = None, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """The same report as a CSV file that opens correctly in Excel."""
    r = _report(session, ctx, class_id, section, report_id)
    name = "class-%s%s-%s.csv" % (r["class"]["grade"], "-" + section if section else "", report_id)
    return Response(reports.to_csv(r), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="%s"' % name})


def _download(session, ctx, class_id, section, report_id, ext, make, media):
    r = _report(session, ctx, class_id, section, report_id)
    name = "class-%s%s-%s.%s" % (r["class"]["grade"], "-" + section if section else "", report_id, ext)
    return Response(make(r), media_type=media, headers={"Content-Disposition": 'attachment; filename="%s"' % name})


@router.get("/classes/{class_id}/reports/{report_id}/pdf")
def report_pdf(class_id: int, report_id: str, section: Optional[str] = None, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """The same report as a PDF."""
    return _download(session, ctx, class_id, section, report_id, "pdf", reports.to_pdf, "application/pdf")


@router.get("/classes/{class_id}/reports/{report_id}/docx")
def report_docx(class_id: int, report_id: str, section: Optional[str] = None, ctx: Ctx = Depends(staff_only), session: Session = Depends(get_session)):
    """The same report as a Word document."""
    return _download(session, ctx, class_id, section, report_id, "docx", reports.to_docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
