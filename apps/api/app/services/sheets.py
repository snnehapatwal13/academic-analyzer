"""The marks grid of a draft assessment: students x topics, with autosaved drafts.

Drafts live in `mark_draft`, never in `score`, so they cannot reach the analytics. Rules: marks are between 0 and the topic's maximum
(two decimals at most); a cleared cell has no mark; an absent student has no marks (un-tick absent before entering any); only a draft
assessment accepts marks; a teacher can enter marks only for students in the sections they teach; a save is all-or-nothing.
"""
from __future__ import annotations

import csv
import io
import math
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from collections import defaultdict
from typing import Dict, List, NamedTuple, Optional, Sequence, Tuple

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import Ctx
from app.models import Assessment, Enrolment, MarkDraft, Recommendation, Score, Student, Topic
from app.scope import can_mark, marking_sections
from app.services.marks import MarksError, _load, to_json


def two_places(x: float) -> float:
    """Round half up on the number as typed (7.555 -> 7.56). Python's round() works on the binary value and would give 7.55."""
    return float(Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _fail(status: int, message: str):
    raise MarksError(status, message)


def _roster_stmt(a: Assessment):
    stmt = (select(Student, Enrolment.section).join(Enrolment, Enrolment.student_id == Student.student_id)
            .where(Enrolment.school_id == a.school_id, Enrolment.class_id == a.class_id, Enrolment.status == "active"))
    if a.for_student_id:                                                         # a reassessment sheet is for one student
        stmt = stmt.where(Student.student_id == a.for_student_id)
    if a.sections:
        stmt = stmt.where(func.lower(func.coalesce(Enrolment.section, "")).in_([x.lower() for x in a.sections]))
    return stmt


def sheet_students(session: Session, ctx: Ctx, a: Assessment) -> List[Tuple[Student, Optional[str]]]:
    """The students on this sheet that the caller may see and enter marks for, with their section."""
    stmt = _roster_stmt(a)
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


class _Cell(NamedTuple):
    marks: Optional[float]
    absent: bool


def _scores(session: Session, assessment_id: int) -> Tuple[Dict[Tuple[int, int], _Cell], List[List[float]]]:
    """A published sheet's marks come from the real scores. Returns the cells and the topics with their maximums."""
    cells: Dict[Tuple[int, int], _Cell] = {}
    maxes: Dict[int, float] = {}
    for sc in session.scalars(select(Score).where(Score.assessment_id == assessment_id, Score.topic_id.is_not(None))):
        cells[(sc.student_id, sc.topic_id)] = _Cell(None if sc.absent_flag else sc.marks_obtained, sc.absent_flag)
        maxes.setdefault(sc.topic_id, sc.max_marks)
    return cells, [[t, m] for t, m in maxes.items()]


def get_sheet(session: Session, ctx: Ctx, assessment_id: int) -> dict:
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    students = sheet_students(session, ctx, a)
    names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == a.school_id))}
    plan = a.plan or []
    if a.status == "published" or a.erp_exam_ref:
        drafts, derived = _scores(session, assessment_id)
        plan = plan or derived
    else:
        drafts = _drafts(session, assessment_id)
    rows = []
    for s, sec in students:
        absent = any((s.student_id, int(t)) in drafts and drafts[(s.student_id, int(t))].absent for t, _ in plan)
        rows.append(dict(student_id=s.student_id, name=s.name, admission_no=s.admission_no, section=sec, absent=absent,
                         marks={str(int(t)): (drafts[(s.student_id, int(t))].marks if (s.student_id, int(t)) in drafts else None) for t, _ in plan}))
    return dict(assessment=to_json(session, ctx, a, cls, sub, typ),
                topics=[dict(topic_id=int(t), name=names.get(int(t), "?"), max_marks=m) for t, m in plan],
                students=rows, summary=_summary(students, plan, drafts), locked=a.status != "draft" or bool(a.erp_exam_ref),
                correctable=a.status == "published" and not a.erp_exam_ref and can_mark(session, ctx, a.class_id, a.subject_id, a.sections))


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


def correct_scores(session: Session, ctx: Ctx, assessment_id: int, cells: Sequence[Tuple[int, int, Optional[float]]], absent: Sequence[Tuple[int, bool]], reason: str) -> dict:
    """Correct marks AFTER publishing. A reason is required and the change is written to the audit log with the old and new values.
    A student added to the class after publishing has no scores yet; the first correction adds them. The caller queues the recompute."""
    from app.services import auth as auth_svc
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    if a.erp_exam_ref:
        _fail(409, "This assessment comes from the ERP. Correct the marks there; they come back on the next sync.")
    if a.status != "published":
        _fail(409, "Marks on a draft are edited on the sheet itself. Corrections are for published assessments.")
    if not can_mark(session, ctx, a.class_id, a.subject_id, a.sections):
        _fail(403, "Only someone assigned to every section of this assessment, or an administrator, can correct its marks.")
    reason = (reason or "").strip()
    if len(reason) < 3:
        _fail(422, "Say why the marks are being corrected (at least a few words). It is kept in the change log.")
    students = {s.student_id: s for s, _ in sheet_students(session, ctx, a)}
    plan = {int(t): float(m) for t, m in (a.plan or [])}
    scores = {(sc.student_id, sc.topic_id): sc for sc in session.scalars(select(Score).where(Score.assessment_id == assessment_id, Score.topic_id.is_not(None)))}
    absent_after = {sid for (sid, _), sc in scores.items() if sc.absent_flag}
    for sid, flag in absent:
        (absent_after.add if flag else absent_after.discard)(sid)
    given = defaultdict(dict)
    for sid, tid, marks in cells:
        given[sid][tid] = marks
    problems: List[str] = []
    for sid, _ in absent:
        if sid not in students:
            problems.append("That student is not on this sheet, or not in your sections.")
    for sid, tid, marks in cells:
        st = students.get(sid)
        if st is None:
            problems.append("That student is not on this sheet, or not in your sections.")
        elif tid not in plan:
            problems.append("That topic is not tagged on this assessment.")
        elif marks is None:
            problems.append("%s: a published mark cannot be cleared. Enter the right mark, or mark the student absent." % st.name)
        elif not math.isfinite(marks) or marks < 0:
            problems.append("Marks cannot be negative.")
        elif marks > plan[tid] + 1e-9:
            problems.append("%s scored more than the %g marks available for this topic." % (st.name, plan[tid]))
        elif sid in absent_after:
            problems.append("%s is marked absent. Untick absent before entering marks." % st.name)
    for sid in {sid for sid, flag in absent if not flag}:                       # absent -> present needs every mark
        missing = [t for t in plan if given.get(sid, {}).get(t) is None]
        if sid in students and missing:
            problems.append("%s is no longer absent, so enter a mark for every topic." % students[sid].name)
    if problems:
        raise MarksError(422, problems[0] + (" (and %d more problem%s)" % (len(problems) - 1, "" if len(problems) == 2 else "s") if len(problems) > 1 else ""))
    changes: List[dict] = []
    touched = set()

    def put(sid: int, tid: int, marks: float, is_absent: bool) -> None:
        sc = scores.get((sid, tid))
        old = None if sc is None else ("absent" if sc.absent_flag else sc.marks_obtained)
        new = "absent" if is_absent else marks
        if sc is None:
            session.add(Score(school_id=a.school_id, student_id=sid, assessment_id=assessment_id, topic_id=tid, marks_obtained=marks, max_marks=plan[tid], absent_flag=is_absent))
        elif old == new:
            return
        else:
            sc.marks_obtained, sc.absent_flag = marks, is_absent
        changes.append(dict(student=students[sid].name, topic_id=tid, old=old, new=new))
        touched.add(sid)

    for sid, flag in absent:
        for tid in plan:
            if flag:
                put(sid, tid, 0.0, True)
    for sid, tid, marks in cells:
        put(sid, tid, two_places(marks), False)
    if not changes:
        _fail(422, "Nothing was changed.")
    session.flush()
    auth_svc.audit(session, "assessment.marks_corrected", None, a.school_id, 200,
                   dict(assessment_id=assessment_id, title=a.title, reason=reason, count=len(changes), changes=changes[:100], by=ctx.user), actor=ctx.email or ctx.user)
    return dict(changed=len(changes), student_ids=sorted(touched))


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


# ---------------------------------------------------------------- publish
def publish(session: Session, ctx: Ctx, assessment_id: int) -> dict:
    """Locks the sheet and writes the draft marks as real scores (the same shape the ERP sync writes). The caller then queues the recompute."""
    from app.services import auth as auth_svc                                   # audit helper
    a, cls, sub, typ = _load(session, ctx, assessment_id)
    if a.erp_exam_ref:
        _fail(409, "This assessment comes from the ERP; its marks are already published.")
    if a.status != "draft":
        _fail(409, "This assessment is already published.")
    if not can_mark(session, ctx, a.class_id, a.subject_id, a.sections):
        _fail(403, "Only someone assigned to every section of this assessment, or an administrator, can publish it.")
    plan = [(int(t), float(m)) for t, m in (a.plan or [])]
    if not plan:
        _fail(409, "This assessment has no tagged topics.")
    if session.scalar(select(func.count()).select_from(Score).where(Score.assessment_id == assessment_id)):
        _fail(409, "This assessment already has scores. Ask an administrator to look at it.")
    from app.services import interventions                                       # the improvement loop
    loop = interventions.loop_for_sheet(session, a.school_id, assessment_id)
    before = interventions._latest(session, a.school_id, loop.student_id, a.subject_id) if loop is not None else None
    roster = [s for s, _ in session.execute(_roster_stmt(a).order_by(Student.name)).all()]          # the WHOLE sheet, not only the caller's sections
    if not roster:
        _fail(409, "There are no students on this sheet, so there is nothing to publish.")
    drafts = _drafts(session, assessment_id)
    if loop is not None and any(drafts.get((st.student_id, t)) is not None and drafts[(st.student_id, t)].absent for st in roster for t, _ in plan):
        _fail(409, "The student is marked absent, so this reassessment cannot be published. Leave it as a draft until the student sits it.")
    missing: List[Tuple[str, int]] = []
    absent_ids: List[int] = []
    for st in roster:
        if any(drafts.get((st.student_id, t)) is not None and drafts[(st.student_id, t)].absent for t, _ in plan):
            absent_ids.append(st.student_id)
            continue
        gaps = sum(1 for t, _ in plan if drafts.get((st.student_id, t)) is None or drafts[(st.student_id, t)].marks is None)
        if gaps:
            missing.append((st.name, gaps))
    if missing:
        who = ", ".join("%s (%d)" % m for m in missing[:5]) + (" and %d more" % (len(missing) - 5) if len(missing) > 5 else "")
        _fail(409, "Marks are missing for %d student%s: %s. Enter them or mark the student absent, then publish." % (len(missing), "" if len(missing) == 1 else "s", who))
    written = 0
    for st in roster:
        is_absent = st.student_id in absent_ids
        for t, mx in plan:
            d = drafts.get((st.student_id, t))
            session.add(Score(school_id=a.school_id, student_id=st.student_id, assessment_id=assessment_id, topic_id=t,
                              marks_obtained=0.0 if is_absent else float(d.marks), max_marks=mx, absent_flag=is_absent))
            written += 1
    now = datetime.utcnow()
    a.status, a.published_at, a.published_by = "published", now, ctx.user
    session.flush()
    loop_out = None
    if loop is not None:
        rec = session.get(Recommendation, loop.rec_id)
        closed = interventions.close_loop(session, a.school_id, loop, rec, a, before)
        loop_out = dict(topic=session.get(Topic, rec.topic_id).name, **closed["result"])
    auth_svc.audit(session, "assessment.published", None, a.school_id, 200, dict(assessment_id=assessment_id, title=a.title, students=len(roster), scores=written, by=ctx.user),
                   actor=ctx.email or ctx.user)
    return dict(published_at=now.isoformat(), students=len(roster), absent=len(absent_ids), scores=written, student_ids=[st.student_id for st in roster], loop=loop_out)


# ------------------------------------------------------------ CSV import
MAX_IMPORT_ROWS = 5000
MAX_IMPORT_BYTES = 2_000_000
ADMISSION_HEADERS = {"admission_no", "admission_number", "admission no", "admission no.", "adm_no", "admission"}
IGNORE_HEADERS = {"name", "student", "student_name", "section"}
ABSENT_YES = {"yes", "y", "true", "1", "abs", "absent", "a"}
ABSENT_NO = {"no", "n", "false", "0", "present", "p"}


def _delimiter(text: str) -> str:
    first = text.splitlines()[0] if text.splitlines() else ""
    return ";" if first.count(";") > first.count(",") else ("\t" if first.count("\t") > first.count(",") else ",")


def template_csv(session: Session, ctx: Ctx, assessment_id: int) -> str:
    """The caller's students with the topic columns and their current marks, ready to edit and import back."""
    sh = get_sheet(session, ctx, assessment_id)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["admission_no", "name"] + [t["name"] for t in sh["topics"]] + ["absent"])
    for r in sh["students"]:
        w.writerow([r["admission_no"] or "", r["name"]] + ["" if r["marks"][str(t["topic_id"])] is None else r["marks"][str(t["topic_id"])] for t in sh["topics"]] + ["yes" if r["absent"] else ""])
    return out.getvalue()


def import_marks(session: Session, ctx: Ctx, assessment_id: int, text: str, commit: bool) -> dict:
    """Checks every row of a wide CSV (admission_no, one column per topic, optional absent). With commit=True the valid rows are saved; the rest are skipped and reported."""
    a, _, _, _ = _load(session, ctx, assessment_id)
    if a.erp_exam_ref:
        _fail(409, "This assessment comes from the ERP and is read-only here.")
    if a.status != "draft":
        _fail(409, "This assessment is published, so its marks are locked.")
    if len(text.encode("utf-8")) > MAX_IMPORT_BYTES:
        _fail(413, "That file is too large (2 MB at most).")
    text = text.lstrip("﻿")
    if not text.strip():
        _fail(422, "The file is empty.")
    reader = csv.DictReader(io.StringIO(text), delimiter=_delimiter(text))
    headers = [h for h in (reader.fieldnames or []) if h is not None]
    low = {h: h.strip().lower() for h in headers}
    adm_h = next((h for h in headers if low[h] in ADMISSION_HEADERS), None)
    if adm_h is None:
        _fail(422, "The file needs an admission_no column. Found: %s." % (", ".join(headers) or "none"))
    plan = {int(t): float(m) for t, m in (a.plan or [])}
    names = {t.topic_id: t.name for t in session.scalars(select(Topic).where(Topic.school_id == a.school_id, Topic.topic_id.in_(list(plan))))}
    by_name = {names[t].lower(): t for t in plan if t in names}
    absent_h = next((h for h in headers if low[h] == "absent"), None)
    matched = {h: by_name[low[h]] for h in headers if low[h] in by_name}
    if not matched:
        _fail(422, "No column matches a topic of this assessment. Expected columns: %s." % ", ".join(names[t] for t in plan if t in names))
    ignored = [h for h in headers if h not in matched and h != adm_h and h != absent_h and low[h] not in IGNORE_HEADERS]
    unmatched_topics = [names[t] for t in plan if t in names and t not in matched.values()]
    students = {(s.admission_no or "").lower(): s for s, _ in sheet_students(session, ctx, a) if s.admission_no}
    drafts = _drafts(session, assessment_id)
    absent_now = {sid for (sid, _), d in drafts.items() if d.absent}
    valid_cells: List[Tuple[int, int, Optional[float]]] = []
    valid_absent: List[Tuple[int, bool]] = []
    rows, seen = [], {}
    counts = dict(update=0, unchanged=0, error=0)
    cells_changed = 0
    for line, raw in enumerate(reader, start=2):
        if line - 1 > MAX_IMPORT_ROWS:
            _fail(413, "That file has more than %d rows. Split it into smaller files." % MAX_IMPORT_ROWS)
        row = {h: (raw.get(h) or "").strip() for h in headers}
        if not any(row.values()):
            continue
        adm = row[adm_h]
        res = dict(line=line, admission_no=adm, name="", status="error", errors=[], changes=0)
        errs: List[str] = []
        st = students.get(adm.lower()) if adm else None
        if not adm:
            errs.append("Admission number is empty.")
        elif st is None:
            errs.append("No student with admission number %s is on this sheet%s." % (adm, " for you" if ctx.role == "teacher" else ""))
        elif adm.lower() in seen:
            errs.append("Admission number %s is already on line %d." % (adm, seen[adm.lower()]))
        else:
            res["name"] = st.name
            seen[adm.lower()] = line
        flag: Optional[bool] = None
        if absent_h and row[absent_h]:
            v = row[absent_h].lower()
            if v in ABSENT_YES:
                flag = True
            elif v in ABSENT_NO:
                flag = False
            else:
                errs.append("Absent must be yes or no, not '%s'." % row[absent_h])
        entered: List[Tuple[int, float]] = []
        for h, tid in matched.items():
            if not row[h]:
                continue                                                         # blank = leave the cell as it is
            try:
                v = float(row[h].replace(",", "."))
            except ValueError:
                errs.append("%s: '%s' is not a number." % (names[tid], row[h]))
                continue
            if not math.isfinite(v) or v < 0:
                errs.append("%s: marks cannot be negative." % names[tid])
            elif v > plan[tid] + 1e-9:
                errs.append("%s: %s is more than the %g marks available." % (names[tid], row[h], plan[tid]))
            else:
                entered.append((tid, two_places(v)))
        if st is not None and not errs:
            if flag is True and entered:
                errs.append("Marked absent but marks were given as well.")
            elif flag is not True and st.student_id in absent_now and entered and flag is not False:
                errs.append("%s is currently absent. Put 'no' in the absent column to enter marks." % st.name)
        if errs:
            res["errors"] = errs
            counts["error"] += 1
            rows.append(res)
            continue
        changes = 0
        row_cells: List[Tuple[int, int, Optional[float]]] = []
        row_absent: List[Tuple[int, bool]] = []
        if flag is True and st.student_id not in absent_now:
            row_absent.append((st.student_id, True))
            changes += 1
        elif flag is False and st.student_id in absent_now:
            row_absent.append((st.student_id, False))
            changes += 1
        if flag is not True:
            for tid, v in entered:
                cur = drafts.get((st.student_id, tid))
                if cur is None or cur.marks != v or (cur.absent and flag is not False):
                    row_cells.append((st.student_id, tid, v))
                    changes += 1
        res["changes"] = changes
        res["status"] = "update" if changes else "unchanged"
        counts[res["status"]] += 1
        cells_changed += changes
        valid_cells.extend(row_cells)
        valid_absent.extend(row_absent)
        rows.append(res)
    in_file = set(seen)
    if commit and (valid_cells or valid_absent):
        save_cells(session, ctx, assessment_id, valid_cells, valid_absent)
    return dict(committed=commit, columns=dict(matched=[dict(header=h, topic_id=t, name=names[t], max_marks=plan[t]) for h, t in matched.items()],
                                                ignored=ignored, topics_without_a_column=unmatched_topics),
                counts=counts, cells_changed=cells_changed, not_in_file=len([k for k in students if k not in in_file]), total=len(rows), rows=rows)
