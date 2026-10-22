"""The marks grid of a draft assessment: students x topics, with autosaved drafts.

Drafts live in `mark_draft`, never in `score`, so they cannot reach the analytics. Rules: marks are between 0 and the topic's maximum
(two decimals at most); a cleared cell has no mark; an absent student has no marks (un-tick absent before entering any); only a draft
assessment accepts marks; a teacher can enter marks only for students in the sections they teach; a save is all-or-nothing.
"""
from __future__ import annotations

import math
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Dict, List, Optional, Sequence, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import Ctx
from app.models import Assessment, Enrolment, MarkDraft, Student, Topic
from app.scope import marking_sections
from app.services.marks import MarksError, _load, to_json


def two_places(x: float) -> float:
    """Round half up on the number as typed (7.555 -> 7.56). Python's round() works on the binary value and would give 7.55."""
    return float(Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _fail(status: int, message: str):
    raise MarksError(status, message)


def sheet_students(session: Session, ctx: Ctx, a: Assessment) -> List[Tuple[Student, Optional[str]]]:
    """The students on this sheet that the caller may see and enter marks for, with their section."""
    stmt = (select(Student, Enrolment.section).join(Enrolment, Enrolment.student_id == Student.student_id)
            .where(Enrolment.school_id == a.school_id, Enrolment.class_id == a.class_id, Enrolment.status == "active"))
    if a.sections:
        stmt = stmt.where(func.lower(func.coalesce(Enrolment.section, "")).in_([x.lower() for x in a.sections]))
    allowed = marking_sections(session, ctx, a.class_id, a.subject_id)
    if allowed is not None and "*" not in allowed:
        stmt = stmt.where(func.lower(func.coalesce(Enrolment.section, "")).in_(allowed)) if allowed else stmt.where(Student.student_id == -1)
    return [(s, sec) for s, sec in session.execute(stmt.order_by(func.coalesce(Enrolment.section, ""), Student.name)).all()]


def _drafts(session: Session, assessment_id: int) -> Dict[Tuple[int, int], MarkDraft]:
    return {(d.student_id, d.topic_id): d for d in session.scalars(select(MarkDraft).where(MarkDraft.assessment_id == assessment_id))}


def _summary(students: Sequence[Tuple[Student, Optional[str]]], topics: Sequence[Sequence[float]], drafts: Dict[Tuple[int, int], MarkDraft]) -> dict:
    absent = {s.student_id for s, _ in students if any(drafts.get((s.student_id, int(t))) is not None and drafts[(s.student_id, int(t))].absent for t, _ in topics)}
    entered = sum(1 for s, _ in students if s.student_id not in absent for t, _ in topics
                  if drafts.get((s.student_id, int(t))) is not None and drafts[(s.student_id, int(t))].marks is not None)
    cells = (len(students) - len(absent)) * len(topics)
    return dict(students=len(students), absent=len(absent), cells=cells, entered=entered, complete=len(students) > 0 and entered == cells)


def get_sheet(session: Session, ctx: Ctx, assessment_id: int) -> dict:
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    students = sheet_students(session, ctx, a)
    drafts = _drafts(session, assessment_id)
    names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == a.school_id))}
    plan = a.plan or []
    rows = []
    for s, sec in students:
        absent = any((s.student_id, int(t)) in drafts and drafts[(s.student_id, int(t))].absent for t, _ in plan)
        rows.append(dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no, section=sec, absent=absent,
                         marks={str(int(t)): (drafts[(s.student_id, int(t))].marks if (s.student_id, int(t)) in drafts else None) for t, _ in plan}))
    return dict(assessment=to_json(session, ctx, a, cls, sub, typ),
                topics=[dict(topic_id=int(t), name=names.get(int(t), "?"), max_marks=m) for t, m in plan],
                students=rows, summary=_summary(students, plan, drafts), locked=a.status != "draft" or bool(a.erp_exam_ref))


def save_cells(session: Session, ctx: Ctx, assessment_id: int, cells: Sequence[Tuple[int, int, Optional[float]]], absent: Sequence[Tuple[int, bool]]) -> dict:
    """Autosave. `cells` are (student_id, topic_id, marks or None); `absent` are (student_id, flag). All or nothing."""
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    if a.erp_exam_ref:
        _fail(409, "This assessment comes from the ERP and is read-only here.")
    if a.status != "draft":
        _fail(409, "This assessment is published, so its marks are locked.")
    students = {s.student_id: s for s, _ in sheet_students(session, ctx, a)}
    plan = {int(t): m for t, m in (a.plan or [])}
    drafts = _drafts(session, assessment_id)
    absent_now = {sid for (sid, tid), d in drafts.items() if d.absent}
    for sid, flag in absent:                                                   # work out the absent set after this request
        (absent_now.add if flag else absent_now.discard)(sid)
    problems: List[dict] = []
    for sid, flag in absent:
        if sid not in students:
            problems.append(dict(student_id=sid, topic_id=None, message="That student is not on this sheet, or not in your sections."))
    clean: List[Tuple[int, int, Optional[float]]] = []
    for sid, tid, marks in cells:
        st = students.get(sid)
        if st is None:
            problems.append(dict(student_id=sid, topic_id=tid, message="That student is not on this sheet, or not in your sections."))
            continue
        if tid not in plan:
            problems.append(dict(student_id=sid, topic_id=tid, message="That topic is not tagged on this assessment."))
            continue
        if marks is None:
            clean.append((sid, tid, None))
            continue
        if not math.isfinite(marks) or marks < 0:
            problems.append(dict(student_id=sid, topic_id=tid, message="Marks cannot be negative."))
        elif marks > plan[tid] + 1e-9:
            problems.append(dict(student_id=sid, topic_id=tid, message="%s scored more than the %g marks available for this topic." % (st.name, plan[tid])))
        elif sid in absent_now:
            problems.append(dict(student_id=sid, topic_id=tid, message="%s is marked absent. Untick absent before entering marks." % st.name))
        else:
            clean.append((sid, tid, two_places(marks)))
    if problems:
        raise MarksError(422, problems[0]["message"] + (" (and %d more problem%s)" % (len(problems) - 1, "" if len(problems) == 2 else "s") if len(problems) > 1 else ""))
    now, who = datetime.utcnow(), ctx.user

    def upsert(sid: int, tid: int, marks: Optional[float], is_absent: bool) -> None:
        d = drafts.get((sid, tid))
        if d is None:
            d = MarkDraft(school_id=a.school_id, assessment_id=assessment_id, student_id=sid, topic_id=tid)
            session.add(d)
            drafts[(sid, tid)] = d
        d.marks, d.absent, d.updated_by, d.updated_at = marks, is_absent, who, now

    for sid, flag in absent:                                                   # absent = every cell of the student, marks cleared
        for tid in plan:
            upsert(sid, tid, None, flag)
    for sid, tid, marks in clean:
        upsert(sid, tid, marks, sid in absent_now)
    session.flush()
    return dict(saved=len(clean) + len(absent), summary=_summary([(s, None) for s in students.values()], list(plan.items()), drafts))


def clear_for_topics(session: Session, assessment_id: int, new_plan: Sequence[Sequence[float]]) -> int:
    """After a draft's topics or marks change: drop drafts for topics that were removed and marks above a lowered maximum. Returns how many marks were cleared."""
    keep = {int(t): m for t, m in new_plan}
    cleared = 0
    for d in session.scalars(select(MarkDraft).where(MarkDraft.assessment_id == assessment_id)):
        if d.topic_id not in keep:
            if d.marks is not None:
                cleared += 1
            session.delete(d)
        elif d.marks is not None and d.marks > keep[d.topic_id] + 1e-9:
            d.marks = None
            cleared += 1
    return cleared


def delete_for_assessment(session: Session, assessment_id: int) -> None:
    session.query(MarkDraft).filter(MarkDraft.assessment_id == assessment_id).delete(synchronize_session=False)
