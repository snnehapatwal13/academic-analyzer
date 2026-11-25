"""The ten class reports, built from stored results (nothing is recomputed) for the students the caller may see, as rows a screen can show or a CSV can carry."""
from __future__ import annotations

import csv
import io
from datetime import datetime
from typing import Callable, Dict, List, Optional, Set, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import load_config
from app.deps import Ctx
from app.models import (AnalyticsConfig, Class, Domain, Intervention, PerformanceRecord, Recommendation, Score, Student, Subject, Topic)
from app.services import views
from app.services.dashboard import scoped_ids

CATALOGUE: List[Tuple[str, str, str]] = [
    ("perf", "Class performance summary", "Current %, predicted score, range, confidence, risk and trend for every student."),
    ("subj", "Subject performance", "Each student's current % in every subject."),
    ("riskd", "Risk distribution", "How many students are at High, Medium and Low risk in each subject."),
    ("topicw", "Topic weakness", "Class average and how many students are weak in each topic, weakest first."),
    ("prio", "Priority topics per student", "Each student's top priority topics with their priority score."),
    ("trend", "Trend report", "Slope, residual spread and trend label for every student and subject."),
    ("cov", "Coverage report", "How much of each subject's final paper has been assessed so far, and the topics not yet tested."),
    ("iveff", "Practice effectiveness", "Topic % and predicted range before and after each reassessment."),
    ("ivlog", "Practice log", "Every practice cycle with its stage and dates."),
    ("cfglog", "Settings log", "Every saved version of the school's rules and what changed."),
]


class ReportError(ValueError):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _r(x: Optional[float], n: int = 1):
    return "" if x is None else round(x, n)


class _Data:
    """Everything the reports read, fetched once for the students in scope."""

    def __init__(self, session: Session, ctx: Ctx, class_id: int, section: Optional[str]):
        self.session, self.ctx, self.school_id, self.class_id = session, ctx, ctx.school_id, class_id
        ids = scoped_ids(session, ctx, class_id, section)
        self.students = sorted(views.class_students(session, self.school_id, class_id, ids), key=lambda s: s.name.lower())
        self.ids: Set[int] = {s.student_id for s in self.students}
        _, self.settings = load_config(session, self.school_id)
        self.subjects = list(session.scalars(select(Subject).where(Subject.school_id == self.school_id, Subject.class_id == class_id).order_by(Subject.subject_id)))
        self.perf: Dict[int, Dict[Tuple[str, Optional[int]], PerformanceRecord]] = {}
        self.pred: Dict[int, dict] = {}
        for s in self.students:
            ts = views.latest_as_of(session, PerformanceRecord, self.school_id, s.student_id)
            self.perf[s.student_id] = {} if ts is None else {(r.level, r.level_ref): r for r in session.scalars(select(PerformanceRecord).where(
                PerformanceRecord.school_id == self.school_id, PerformanceRecord.student_id == s.student_id, PerformanceRecord.as_of == ts))}
            self.pred[s.student_id] = views.latest_predictions(session, self.school_id, s.student_id)
        self.topics = {t.topic_id: (t, d, sub) for t, d, sub in session.execute(select(Topic, Domain, Subject).join(Domain, Domain.domain_id == Topic.domain_id)
                                                                                .join(Subject, Subject.subject_id == Domain.subject_id)
                                                                                .where(Topic.school_id == self.school_id, Subject.class_id == class_id))}


# ---------------------------------------------------------------- the ten reports
def _perf(d: _Data):
    rows = []
    for s in d.students:
        o, p = d.perf[s.student_id].get(("overall", None)), d.pred[s.student_id].get(None)
        rows.append([s.name, s.admission_no or "", _r(o.pct) if o else "", _r(p.predicted) if p else "", "%d–%d" % (p.low, p.high) if p else "", p.confidence if p else "", p.risk if p else "", (o.trend or "") if o else ""])
    return ["Student", "Admission no", "Current %", "Predicted %", "Range", "Confidence", "Risk", "Trend"], rows


def _subj(d: _Data):
    rows = [[s.name] + [(_r(d.perf[s.student_id][("subject", sub.subject_id)].pct) if ("subject", sub.subject_id) in d.perf[s.student_id] else "") for sub in d.subjects] for s in d.students]
    return ["Student"] + [sub.name for sub in d.subjects], rows


def _riskd(d: _Data):
    rows = []
    for sub in [None] + d.subjects:
        key = None if sub is None else sub.subject_id
        risks = [d.pred[s.student_id][key].risk for s in d.students if key in d.pred[s.student_id]]
        rows.append(["Overall" if sub is None else sub.name, risks.count("High"), risks.count("Medium"), risks.count("Low"), len(d.students) - len(risks)])
    return ["Subject", "High", "Medium", "Low", "No result yet"], rows


def _topicw(d: _Data):
    out = []
    for tid, (t, dom, sub) in d.topics.items():
        vals = [d.perf[s.student_id][("topic", tid)].pct for s in d.students if ("topic", tid) in d.perf[s.student_id]]
        if vals:
            out.append([sub.name, t.name, round(t.exam_weight, 2), _r(sum(vals) / len(vals)), sum(1 for v in vals if v < d.settings.bands.needs_improvement), len(vals)])
    return ["Subject", "Topic", "Exam weight", "Class average %", "Students below the 'needs improvement' line", "Students assessed"], sorted(out, key=lambda r: r[3])


def _prio(d: _Data):
    rows = []
    for s in d.students:
        ts = d.session.scalar(select(func.max(Recommendation.as_of)).where(Recommendation.school_id == d.school_id, Recommendation.student_id == s.student_id))
        if ts is None:
            continue
        for r in d.session.scalars(select(Recommendation).where(Recommendation.school_id == d.school_id, Recommendation.student_id == s.student_id, Recommendation.as_of == ts,
                                                                 Recommendation.priority_rank.is_not(None)).order_by(Recommendation.priority_rank)):
            t = d.topics.get(r.topic_id)
            pr = d.perf[s.student_id].get(("topic", r.topic_id))
            rows.append([s.name, r.priority_rank, t[2].name if t else "", t[0].name if t else "", _r(pr.pct) if pr else "", (pr.trend or "") if pr else "", _r(r.priority_score)])
    return ["Student", "Rank", "Subject", "Topic", "Topic %", "Trend", "Priority score"], rows


def _trend(d: _Data):
    rows = []
    for s in d.students:
        for sub in d.subjects:
            r = d.perf[s.student_id].get(("subject", sub.subject_id))
            if r:
                rows.append([s.name, sub.name, _r(r.slope), _r(r.residual_sd), r.n_assessments, r.trend or ""])
    return ["Student", "Subject", "Slope per assessment", "Residual SD", "Assessments", "Trend"], rows


def _cov(d: _Data):
    tested = set(d.session.scalars(select(Score.topic_id).where(Score.school_id == d.school_id, Score.student_id.in_(d.ids or {-1}), Score.topic_id.is_not(None)).distinct()))
    rows = []
    for sub in d.subjects:
        active = [(t, dom) for t, dom, sb in d.topics.values() if sb.subject_id == sub.subject_id and t.is_active]
        total = sum(t.exam_weight for t, _ in active)
        done = sum(t.exam_weight for t, _ in active if t.topic_id in tested)
        untested = sorted("%s %.2f" % (t.name, t.exam_weight) for t, _ in active if t.topic_id not in tested)
        rows.append([sub.name, round(100 * done / total) if total else 0, "; ".join(untested) or "None"])
    return ["Subject", "Share of the final paper assessed %", "Topics not yet tested (exam weight)"], rows


def _ivs(d: _Data):
    return d.session.execute(select(Intervention, Recommendation).join(Recommendation, Recommendation.rec_id == Intervention.rec_id)
                             .where(Intervention.school_id == d.school_id, Intervention.student_id.in_(d.ids or {-1})).order_by(Intervention.intervention_id)).all()


def _iveff(d: _Data):
    names = {s.student_id: s.name for s in d.students}
    rows = []
    for iv, rec in _ivs(d):
        res = iv.result
        if iv.status != "reassessed" or not res:
            continue
        t = d.topics.get(rec.topic_id)
        b, a = res.get("before") or {}, res.get("after") or {}
        rows.append([names[iv.student_id], t[2].name if t else "", t[0].name if t else "", res.get("topic_before", ""), res.get("topic_after", ""), res.get("shift", ""),
                     "%s–%s" % (b.get("low"), b.get("high")) if b else "", "%s–%s" % (a.get("low"), a.get("high")) if a else "", a.get("risk", "")])
    return ["Student", "Subject", "Topic", "Topic % before", "Topic % after", "Shift in estimate", "Range before", "Range after", "Risk after"], rows


def _ivlog(d: _Data):
    names = {s.student_id: s.name for s in d.students}
    rows = []
    for iv, rec in _ivs(d):
        t = d.topics.get(rec.topic_id)
        rows.append([iv.intervention_id, names[iv.student_id], t[2].name if t else "", t[0].name if t else "", iv.status.replace("_", " "),
                     iv.start_date.isoformat() if iv.start_date else "", iv.due_date.isoformat() if iv.due_date else "", iv.completed_at.date().isoformat() if iv.completed_at else ""])
    return ["ID", "Student", "Subject", "Topic", "Stage", "Start", "Due", "Completed"], rows


def _cfglog(d: _Data):
    rows = [[c.version, c.created_at.strftime("%Y-%m-%d %H:%M"), c.created_by or "system", c.note or ("Initial settings" if c.version == 1 else "")]
            for c in d.session.scalars(select(AnalyticsConfig).where(AnalyticsConfig.school_id == d.school_id).order_by(AnalyticsConfig.version.desc()))]
    return ["Version", "Saved", "By", "What changed"], rows


BUILDERS: Dict[str, Callable[[_Data], Tuple[List[str], List[list]]]] = {
    "perf": _perf, "subj": _subj, "riskd": _riskd, "topicw": _topicw, "prio": _prio, "trend": _trend, "cov": _cov, "iveff": _iveff, "ivlog": _ivlog, "cfglog": _cfglog,
}


def build(session: Session, ctx: Ctx, class_id: int, section: Optional[str], report_id: str) -> dict:
    if report_id not in BUILDERS:
        raise ReportError(404, "There is no report called '%s'." % report_id)
    name, desc = next((n, d_) for i, n, d_ in CATALOGUE if i == report_id)
    cls = session.get(Class, class_id)
    data = _Data(session, ctx, class_id, section)
    columns, rows = BUILDERS[report_id](data)
    return dict(id=report_id, name=name, description=desc, **{"class": dict(id=cls.class_id, grade=cls.grade, academic_year=cls.academic_year)}, section=section or None,
                generated_at=datetime.utcnow().isoformat(), students=len(data.students), columns=columns, rows=rows)


def _safe(v) -> str:
    """Spreadsheets treat a cell that starts with = + - or @ as a formula. A student's name must never run as one."""
    text = "" if v is None else str(v)
    return "'" + text if text[:1] in ("=", "+", "@") or (text[:1] == "-" and not _is_number(text)) else text


def _is_number(text: str) -> bool:
    try:
        float(text)
        return True
    except ValueError:
        return False


def to_csv(report: dict) -> str:
    """UTF-8 with a byte-order mark, so Excel shows characters such as the en dash correctly."""
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\r\n")
    w.writerow([_safe(c) for c in report["columns"]])
    for r in report["rows"]:
        w.writerow([_safe(v) for v in r])
    return "﻿" + out.getvalue()


def _title_lines(report: dict) -> Tuple[str, str]:
    c = report["class"]
    scope = "Class %s%s · %s" % (c["grade"], " · Section %s" % report["section"] if report.get("section") else "", c["academic_year"])
    made = datetime.fromisoformat(report["generated_at"]).strftime("%d %b %Y, %H:%M")
    return report["name"], "%s · %d student%s · made %s" % (scope, report["students"], "" if report["students"] == 1 else "s", made)


def _cell(v) -> str:
    return "—" if v in ("", None) else str(_safe(v))


def to_pdf(report: dict) -> bytes:
    """A landscape A4 table: title, who and when, the header row repeated on every page."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    title, sub = _title_lines(report)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=12 * mm, rightMargin=12 * mm, topMargin=12 * mm, bottomMargin=12 * mm, title=title)
    base = getSampleStyleSheet()
    cell = ParagraphStyle("cell", parent=base["BodyText"], fontSize=8, leading=10)
    head = ParagraphStyle("head", parent=cell, fontName="Helvetica-Bold", textColor=colors.HexColor("#555555"))
    story = [Paragraph(title, ParagraphStyle("t", parent=base["Title"], alignment=0, fontSize=16, spaceAfter=2)),
             Paragraph(sub, ParagraphStyle("s", parent=cell, textColor=colors.HexColor("#6b6b6b"))), Spacer(1, 6 * mm)]
    if not report["rows"]:
        story.append(Paragraph("There is nothing to show in this report yet.", cell))
    else:
        data = [[Paragraph(str(c), head) for c in report["columns"]]] + [[Paragraph(_cell(v), cell) for v in r] for r in report["rows"]]
        t = Table(data, repeatRows=1)
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f7f6f5")), ("LINEBELOW", (0, 0), (-1, -1), 0.4, colors.HexColor("#e3e3e3")),
                               ("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
        story.append(t)

    def footer(canvas, d):
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.HexColor("#6b6b6b"))
        canvas.drawRightString(landscape(A4)[0] - 12 * mm, 7 * mm, "Page %d" % d.page)
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


def to_docx(report: dict) -> bytes:
    """A Word document (landscape) with the report as one table, header row repeated on every page."""
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Mm, Pt

    title, sub = _title_lines(report)
    d = Document()
    s = d.sections[0]
    s.orientation, s.page_width, s.page_height = WD_ORIENT.LANDSCAPE, Mm(297), Mm(210)
    s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Mm(12)
    d.add_heading(title, level=1)
    d.add_paragraph(sub)
    if not report["rows"]:
        d.add_paragraph("There is nothing to show in this report yet.")
    else:
        t = d.add_table(rows=1, cols=len(report["columns"]))
        t.style = "Light Grid Accent 1"
        for i, c in enumerate(report["columns"]):
            t.rows[0].cells[i].text = str(c)
        trpr = t.rows[0]._tr.get_or_add_trPr()
        hdr = OxmlElement("w:tblHeader")
        hdr.set(qn("w:val"), "true")
        trpr.append(hdr)
        for r in report["rows"]:
            cells = t.add_row().cells
            for i, v in enumerate(r):
                cells[i].text = _cell(v)
        for row in t.rows:
            for c in row.cells:
                for p in c.paragraphs:
                    for run in p.runs:
                        run.font.size = Pt(8)
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()
