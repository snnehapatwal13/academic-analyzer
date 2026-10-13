"""ERP sync (FR-02, FR-04): read-only pull of students, enrolments, exams and topic-tagged marks.

The real source is the myMschool MySQL database. Locally an ``ErpSource`` is backed by CSV files
(``CsvErpSource``); swapping in a MySQL-backed source only needs the same four methods.
Sync is idempotent and returns which students' scores changed, so the pipeline can recompute just them.
"""
from __future__ import annotations

import csv
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Protocol, Set, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (Assessment, AssessmentType, Class, Domain, Enrolment, Score, Student, Subject, Topic)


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


@dataclass
class SyncResult:
    students_added: int = 0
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

    # --- students
    students: Dict[str, Student] = {s.erp_student_ref: s for s in session.scalars(
        select(Student).where(Student.school_id == school_id))}
    for row in source.students():
        ref = row["erp_student_ref"]
        if ref not in students:
            s = Student(school_id=school_id, erp_student_ref=ref, name=row["name"],
                        admission_no=row.get("admission_no") or None)
            session.add(s)
            students[ref] = s
            res.students_added += 1
        else:
            students[ref].name = row["name"]
    session.flush()

    # --- classes / enrolments
    classes = {(c.grade, c.academic_year): c for c in session.scalars(select(Class).where(Class.school_id == school_id))}
    enrolled = {(e.student_id, e.class_id) for e in session.scalars(
        select(Enrolment).where(Enrolment.school_id == school_id))}
    for row in source.enrolments():
        cls = classes.get((int(row["grade"]), row["academic_year"]))
        stu = students.get(row["erp_student_ref"])
        if cls is None or stu is None:
            res.errors.append(f"enrolment skipped: {row}")
            continue
        if (stu.student_id, cls.class_id) not in enrolled:
            session.add(Enrolment(school_id=school_id, student_id=stu.student_id, class_id=cls.class_id,
                                  section=row.get("section") or None, academic_year=row["academic_year"],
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
        cls = classes.get((int(row["grade"]), row["academic_year"]))
        subj = subjects.get((cls.class_id, row["subject"])) if cls else None
        typ = types.get(row["type"])
        if subj is None or typ is None:
            res.errors.append(f"exam {ref} skipped: unknown subject/type ({row['subject']}/{row['type']})")
            continue
        exam_subject[ref] = subj
        if ref not in assessments:
            a = Assessment(school_id=school_id, class_id=cls.class_id, subject_id=subj.subject_id,
                           type_id=typ.type_id, title=row["title"], date=date.fromisoformat(row["date"]),
                           max_marks=float(row["max_marks"]), erp_exam_ref=ref)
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
        got, mx = (0.0 if absent else float(row["marks_obtained"])), float(row["max_marks"])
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
