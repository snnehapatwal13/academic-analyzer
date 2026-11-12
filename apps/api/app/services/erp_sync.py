"""ERP sync (FR-02, FR-04): read-only pull of students, enrolments, exams and topic-tagged marks.

An ``ErpSource`` is anything with the four methods below (the contract is written out in docs/ERP-ADAPTER.md). ``CsvErpSource`` reads CSV
files; ``app.services.erp_sources`` adds a database-backed source and the environment-driven choice between them.
Sync is idempotent and returns which students' scores changed, so the pipeline can recompute just them. It never writes to the ERP.
"""
from __future__ import annotations

import csv
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Protocol, Set, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (Assessment, AssessmentType, Class, Domain, Enrolment, Score, Section, Student, Subject, Topic)


class ErpSource(Protocol):
    def students(self) -> Iterable[dict]: ...      # erp_student_ref, name, admission_no
    def enrolments(self) -> Iterable[dict]: ...    # erp_student_ref, grade, section, academic_year, status
    def exams(self) -> Iterable[dict]: ...         # erp_exam_ref, grade, academic_year, subject, type, title, date, max_marks, published
    def marks(self) -> Iterable[dict]: ...         # erp_exam_ref, erp_student_ref, topic, marks_obtained, max_marks, absent


class CsvErpSource:
    FILES = ("students", "enrolments", "exams", "marks")

    def __init__(self, directory: Path | str):
        self.dir = Path(directory)

    def _read(self, name: str) -> List[dict]:
        with open(self.dir / f"{name}.csv", newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))

    def students(self): return self._read("students")
    def enrolments(self): return self._read("enrolments")
    def exams(self): return self._read("exams")
    def marks(self): return self._read("marks")


class ErpContractError(ValueError):
    """The ERP data does not follow the contract (a file or column is missing). The message says what and where, and is safe to show an admin."""


# table -> (required columns, optional columns). Column names are exactly what the source must return.
CONTRACT: Dict[str, Tuple[Tuple[str, ...], Tuple[str, ...]]] = {
    "students": (("erp_student_ref", "name"), ("admission_no",)),
    "enrolments": (("erp_student_ref", "grade", "academic_year"), ("section", "status")),
    "exams": (("erp_exam_ref", "grade", "academic_year", "subject", "type", "title", "date", "max_marks"), ("published",)),
    "marks": (("erp_exam_ref", "erp_student_ref", "topic", "marks_obtained", "max_marks"), ("absent",)),
}


class Checked:
    """Wraps a source: reads each table once, checks its columns against CONTRACT, and serves it from memory.
    A missing file or column becomes an ErpContractError that names it, instead of a KeyError in the middle of a sync."""

    def __init__(self, source: "ErpSource"):
        self._source, self._cache = source, {}

    def _table(self, name: str) -> List[dict]:
        if name not in self._cache:
            try:
                rows = list(getattr(self._source, name)())
            except FileNotFoundError as e:
                raise ErpContractError("The ERP '%s' data was not found (%s)." % (name, getattr(e, "filename", None) or e))
            except ErpContractError:
                raise
            except Exception as e:  # noqa: BLE001 - a driver, network or SQL error from the source
                raise ErpContractError("Could not read the ERP '%s' data: %s" % (name, e))
            required, _ = CONTRACT[name]
            if rows:
                missing = [c for c in required if c not in rows[0]]
                if missing:
                    raise ErpContractError("The ERP '%s' data is missing the column%s %s. It has: %s. See docs/ERP-ADAPTER.md."
                                           % (name, "s" if len(missing) > 1 else "", ", ".join("'%s'" % m for m in missing), ", ".join(rows[0]) or "none"))
            self._cache[name] = rows
        return self._cache[name]

    def students(self): return self._table("students")
    def enrolments(self): return self._table("enrolments")
    def exams(self): return self._table("exams")
    def marks(self): return self._table("marks")


@dataclass
class SyncResult:
    students_added: int = 0
    students_linked: int = 0            # students already in the school (same admission number) that the ERP now knows by its own reference
    sections_added: int = 0
    enrolments_added: int = 0
    assessments_added: int = 0
    scores_added: int = 0
    scores_updated: int = 0
    errors: List[str] = field(default_factory=list)
    changed_student_ids: Set[int] = field(default_factory=set)
    changed_assessment_ids: Set[int] = field(default_factory=set)

    @property
    def changed(self) -> bool:
        return bool(self.changed_student_ids)


def _truthy(v) -> bool:
    return str(v).strip().lower() in ("1", "true", "yes", "y")


def sync_school(session: Session, school_id: int, source: ErpSource,
                exam_refs: Optional[Iterable[str]] = None) -> SyncResult:
    """Full sync (exam_refs=None) or incremental sync of just the published exams named in exam_refs."""
    res = SyncResult()
    wanted = set(exam_refs) if exam_refs is not None else None
    source = source if isinstance(source, Checked) else Checked(source)

    # --- students
    students: Dict[str, Student] = {s.erp_student_ref: s for s in session.scalars(
        select(Student).where(Student.school_id == school_id))}
    by_admission = {(s.admission_no or "").lower(): s for s in students.values() if s.admission_no}
    erp_refs = {r["erp_student_ref"] for r in source.students()}
    for row in source.students():
        ref = row["erp_student_ref"]
        known = by_admission.get((row.get("admission_no") or "").lower()) if ref not in students else None
        if known is not None and known.erp_student_ref != ref and known.erp_student_ref not in erp_refs:
            # added by hand or by CSV before the ERP was connected: the ERP now supplies the reference, but it is the same person
            del students[known.erp_student_ref]
            known.erp_student_ref = ref
            students[ref] = known
            res.students_linked += 1
        if ref not in students:
            s = Student(school_id=school_id, erp_student_ref=ref, name=row["name"],
                        admission_no=row.get("admission_no") or None)
            session.add(s)
            students[ref] = s
            if s.admission_no:
                by_admission[s.admission_no.lower()] = s
            res.students_added += 1
        else:
            students[ref].name = row["name"]
    session.flush()

    # --- classes / enrolments
    classes = {(c.grade, c.academic_year): c for c in session.scalars(select(Class).where(Class.school_id == school_id))}
    enrolled = {(e.student_id, e.class_id) for e in session.scalars(
        select(Enrolment).where(Enrolment.school_id == school_id))}
    sections = {(sec.class_id, sec.name.lower()) for sec in session.scalars(select(Section).where(Section.school_id == school_id))}
    for row in source.enrolments():
        try:
            grade = int(row["grade"])
        except (TypeError, ValueError):
            res.errors.append(f"enrolment skipped: grade '{row.get('grade')}' is not a number ({row.get('erp_student_ref')})")
            continue
        cls = classes.get((grade, row["academic_year"]))
        stu = students.get(row["erp_student_ref"])
        if cls is None or stu is None:
            res.errors.append(f"enrolment skipped: {row}")
            continue
        if (stu.student_id, cls.class_id) not in enrolled:
            section = (row.get("section") or "").strip() or None
            if section and (cls.class_id, section.lower()) not in sections:          # the ERP is the source of truth for sections while it is connected
                session.add(Section(school_id=school_id, class_id=cls.class_id, name=section))
                sections.add((cls.class_id, section.lower()))
                res.sections_added += 1
            session.add(Enrolment(school_id=school_id, student_id=stu.student_id, class_id=cls.class_id,
                                  section=section, academic_year=row["academic_year"],
                                  status=row.get("status") or "active"))
            enrolled.add((stu.student_id, cls.class_id))
            res.enrolments_added += 1

    # --- lookups for exams / topic tagging
    subjects = {(s.class_id, s.name): s for s in session.scalars(select(Subject).where(Subject.school_id == school_id))}
    types = {t.name: t for t in session.scalars(select(AssessmentType).where(AssessmentType.school_id == school_id))}
    topics: Dict[Tuple[int, str], Topic] = {}
    for t, d in session.execute(select(Topic, Domain).join(Domain, Domain.domain_id == Topic.domain_id)
                                .where(Topic.school_id == school_id)):
        topics[(d.subject_id, t.name)] = t
    assessments = {a.erp_exam_ref: a for a in session.scalars(
        select(Assessment).where(Assessment.school_id == school_id))}

    exam_subject: Dict[str, Subject] = {}
    for row in source.exams():
        ref = row["erp_exam_ref"]
        if not _truthy(row.get("published", "true")) or (wanted is not None and ref not in wanted):
            continue
        try:
            grade, on, max_marks = int(row["grade"]), date.fromisoformat(row["date"]), float(row["max_marks"])
        except (TypeError, ValueError):
            res.errors.append(f"exam {ref} skipped: grade, date (YYYY-MM-DD) or max_marks is not valid")
            continue
        cls = classes.get((grade, row["academic_year"]))
        subj = subjects.get((cls.class_id, row["subject"])) if cls else None
        typ = types.get(row["type"])
        if subj is None or typ is None:
            res.errors.append(f"exam {ref} skipped: unknown subject/type ({row['subject']}/{row['type']})")
            continue
        exam_subject[ref] = subj
        if ref not in assessments:
            a = Assessment(school_id=school_id, class_id=cls.class_id, subject_id=subj.subject_id,
                           type_id=typ.type_id, title=row["title"], date=on,
                           max_marks=max_marks, erp_exam_ref=ref)
            session.add(a)
            assessments[ref] = a
            res.assessments_added += 1
    session.flush()

    # --- topic-tagged marks
    synced_ids = [assessments[r].assessment_id for r in exam_subject]
    existing: Dict[Tuple[int, int, int], Score] = {}
    if synced_ids:
        for sc in session.scalars(select(Score).where(Score.school_id == school_id,
                                                      Score.assessment_id.in_(synced_ids))):
            existing[(sc.student_id, sc.assessment_id, sc.topic_id)] = sc
    for row in source.marks():
        ref = row["erp_exam_ref"]
        subj = exam_subject.get(ref)
        stu = students.get(row["erp_student_ref"])
        if subj is None:
            continue  # exam unpublished, filtered out, or already reported as an error
        topic = topics.get((subj.subject_id, row["topic"]))
        if stu is None or topic is None:
            res.errors.append(f"mark skipped ({ref}, {row['erp_student_ref']}, {row['topic']}): unknown student/topic")
            continue
        absent = _truthy(row.get("absent", "false"))
        try:
            got, mx = (0.0 if absent else float(row["marks_obtained"])), float(row["max_marks"])
        except (TypeError, ValueError):
            res.errors.append(f"mark skipped ({ref}, {row['erp_student_ref']}, {row['topic']}): not a number")
            continue
        if got > mx or got < 0 or mx <= 0:
            res.errors.append(f"mark skipped ({ref}, {row['erp_student_ref']}, {row['topic']}): {got}/{mx} invalid")
            continue
        a = assessments[ref]
        key = (stu.student_id, a.assessment_id, topic.topic_id)
        sc = existing.get(key)
        if sc is None:
            session.add(Score(school_id=school_id, student_id=stu.student_id, assessment_id=a.assessment_id,
                              topic_id=topic.topic_id, marks_obtained=got, max_marks=mx, absent_flag=absent))
            res.scores_added += 1
        elif (sc.marks_obtained, sc.max_marks, sc.absent_flag) != (got, mx, absent):
            sc.marks_obtained, sc.max_marks, sc.absent_flag = got, mx, absent
            res.scores_updated += 1
        else:
            continue
        res.changed_student_ids.add(stu.student_id)
        res.changed_assessment_ids.add(a.assessment_id)
    session.flush()
    return res
