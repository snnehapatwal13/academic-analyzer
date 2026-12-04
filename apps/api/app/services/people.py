"""Students and their enrolments, including bulk CSV import.

- An admission number identifies a student within a school (it doubles as `erp_student_ref`, so an ERP sync that uses admission
  numbers lands on the same person).
- A section can only be used if the admin created it for that class first.
- A student is enrolled in at most one class per academic year.
- A student with marks is never deleted; withdrawing keeps all history.
- CSV import is two phases: preview (check every row, save nothing) and commit (save the good rows, skip and report the bad ones).
"""
from __future__ import annotations

import csv
import io
from typing import Dict, List, Optional, Tuple

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import AcademicYear, Class, Enrolment, Guardian, Membership, Score, Section, Student

MAX_ROWS = 5000
MAX_BYTES = 5_000_000
TEMPLATE = "admission_no,name,class,section,academic_year\nA1001,Asha Verma,10,A,2026-27\nA1002,Bela Rao,10,B,\n"
ALIASES = {
    "admission_no": {"admission_no", "admission_number", "admission_no.", "adm_no", "admission"},
    "name": {"name", "student_name", "full_name", "student"},
    "class": {"class", "grade", "std", "standard"},
    "section": {"section", "sec", "division"},
    "academic_year": {"academic_year", "year", "session"},
}


class PeopleError(ValueError):
    """A validation or history-protecting rule; the message is safe to show to the user."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _own(session: Session, model, school_id: int, pk: int, what: str):
    obj = session.get(model, pk)
    if obj is None or obj.school_id != school_id:
        raise PeopleError(404, "%s not found." % what)
    return obj


def current_year(session: Session, school_id: int) -> Optional[str]:
    return session.scalar(select(AcademicYear.label).where(AcademicYear.school_id == school_id, AcademicYear.is_current.is_(True)))


# ------------------------------------------------------------ shared checks
def _find_section(session: Session, class_id: int, name: Optional[str], grade: int) -> Optional[str]:
    """The section's stored spelling, or None when no section was given. Refuses a section the class does not have."""
    name = (name or "").strip()
    if not name:
        return None
    s = session.scalar(select(Section).where(Section.class_id == class_id, func.lower(Section.name) == name.lower()))
    if s is None:
        raise PeopleError(422, "Section %s does not exist in Class %d. Add it under Academic years, classes and sections first." % (name, grade))
    return s.name


def _student_by_admission(session: Session, school_id: int, admission_no: str) -> Optional[Student]:
    return session.scalar(select(Student).where(Student.school_id == school_id, func.lower(Student.admission_no) == admission_no.lower()))


def _check_roll(session: Session, class_id: int, section: Optional[str], roll_no: Optional[str], own_enrolment_id: Optional[int]) -> None:
    """A roll number is unique within a class section (among active students)."""
    if not roll_no:
        return
    if len(roll_no) > 20:
        raise PeopleError(422, "Roll number is too long (20 characters at most).")
    stmt = select(Enrolment).where(Enrolment.class_id == class_id, Enrolment.status == "active", func.lower(Enrolment.roll_no) == roll_no.lower(),
                                   func.lower(func.coalesce(Enrolment.section, "")) == (section or "").lower())
    clash = session.scalar(stmt)
    if clash is not None and clash.enrolment_id != own_enrolment_id:
        raise PeopleError(409, "Roll number %s is already taken in this section." % roll_no)


def _active_enrolment(session: Session, student_id: int, year: str) -> Optional[Enrolment]:
    return session.scalar(select(Enrolment).where(Enrolment.student_id == student_id, Enrolment.academic_year == year, Enrolment.status == "active"))


def _plan(session: Session, school_id: int, cls: Class, admission_no: str, name: str, section: Optional[str]) -> Tuple[str, Optional[Student]]:
    """Validates one student against a class. Returns ('new'|'update', existing student). Raises PeopleError when it cannot be saved."""
    admission_no, name = admission_no.strip(), name.strip()
    if not admission_no:
        raise PeopleError(422, "Admission number is required.")
    if len(admission_no) > 50:
        raise PeopleError(422, "Admission number is too long (50 characters at most).")
    if not name:
        raise PeopleError(422, "Name is required.")
    if len(name) > 200:
        raise PeopleError(422, "Name is too long (200 characters at most).")
    _find_section(session, cls.class_id, section, cls.grade)
    stu = _student_by_admission(session, school_id, admission_no)
    if stu is None:
        return "new", None
    other = _active_enrolment(session, stu.student_id, cls.academic_year)
    if other is not None and other.class_id != cls.class_id:
        c = session.get(Class, other.class_id)
        raise PeopleError(409, "%s is already enrolled in Class %d for %s. A student is in one class per year." % (stu.name, c.grade, cls.academic_year))
    return "update", stu


def _apply(session: Session, school_id: int, cls: Class, admission_no: str, name: str, section: Optional[str], roll_no: Optional[str] = None) -> Tuple[str, Student]:
    action, stu = _plan(session, school_id, cls, admission_no, name, section)
    section = _find_section(session, cls.class_id, section, cls.grade)
    admission_no, name = admission_no.strip(), name.strip()
    if stu is None:
        stu = Student(school_id=school_id, erp_student_ref=admission_no, name=name, admission_no=admission_no)
        session.add(stu)
        session.flush()
    else:
        stu.name = name
    enr = _active_enrolment(session, stu.student_id, cls.academic_year)
    roll_no = (roll_no or "").strip() or None
    if enr is None:
        _check_roll(session, cls.class_id, section, roll_no, None)
        session.add(Enrolment(school_id=school_id, student_id=stu.student_id, class_id=cls.class_id, section=section, roll_no=roll_no, academic_year=cls.academic_year, status="active"))
    else:
        enr.section = section if section is not None else enr.section
        if roll_no is not None:
            _check_roll(session, cls.class_id, enr.section, roll_no, enr.enrolment_id)
            enr.roll_no = roll_no
    session.flush()
    return action, stu


# --------------------------------------------------------------- one student
def create_student(session: Session, school_id: int, class_id: int, admission_no: str, name: str, section: Optional[str], roll_no: Optional[str] = None) -> Student:
    cls = _own(session, Class, school_id, class_id, "Class")
    if _student_by_admission(session, school_id, admission_no.strip()):
        raise PeopleError(409, "Admission number %s already belongs to a student." % admission_no.strip())
    return _apply(session, school_id, cls, admission_no, name, section, roll_no)[1]


def update_student(session: Session, school_id: int, student_id: int, name: Optional[str], admission_no: Optional[str], roll_no: Optional[str] = None) -> Student:
    s = _own(session, Student, school_id, student_id, "Student")
    if name is not None:
        if not name.strip():
            raise PeopleError(422, "Name is required.")
        s.name = name.strip()
    if admission_no is not None and admission_no.strip() != (s.admission_no or ""):
        adm = admission_no.strip()
        if not adm:
            raise PeopleError(422, "Admission number is required.")
        clash = _student_by_admission(session, school_id, adm)
        if clash is not None and clash.student_id != student_id:
            raise PeopleError(409, "Admission number %s already belongs to %s." % (adm, clash.name))
        s.admission_no = adm                    # erp_student_ref is left alone: it is how the ERP knows this student
    if roll_no is not None:
        enr = session.scalar(select(Enrolment).where(Enrolment.student_id == student_id, Enrolment.status == "active").order_by(Enrolment.enrolment_id.desc()))
        if enr is not None:
            r = roll_no.strip() or None
            _check_roll(session, enr.class_id, enr.section, r, enr.enrolment_id)
            enr.roll_no = r
    session.flush()
    return s


def update_enrolment(session: Session, school_id: int, enrolment_id: int, section: Optional[str], clear_section: bool, status: Optional[str]) -> Enrolment:
    e = _own(session, Enrolment, school_id, enrolment_id, "Enrolment")
    cls = session.get(Class, e.class_id)
    if section is not None or clear_section:
        e.section = None if clear_section else _find_section(session, e.class_id, section, cls.grade)
    if status is not None:
        if status not in ("active", "withdrawn"):
            raise PeopleError(422, "Status must be active or withdrawn.")
        if status == "active" and e.status != "active":
            other = _active_enrolment(session, e.student_id, e.academic_year)
            if other is not None and other.enrolment_id != e.enrolment_id:
                raise PeopleError(409, "This student is already active in another class for %s." % e.academic_year)
        e.status = status
    session.flush()
    return e


def delete_student(session: Session, school_id: int, student_id: int) -> None:
    s = _own(session, Student, school_id, student_id, "Student")
    if session.scalar(select(func.count()).select_from(Score).where(Score.student_id == student_id)):
        raise PeopleError(409, "%s has marks, so cannot be deleted. Withdraw them instead; their history stays." % s.name)
    if session.scalar(select(func.count()).select_from(Membership).where(Membership.student_id == student_id)) or \
            session.scalar(select(func.count()).select_from(Guardian).where(Guardian.student_id == student_id)):
        raise PeopleError(409, "%s has a student or parent login linked. Remove those first, or withdraw the student." % s.name)
    session.query(Enrolment).filter(Enrolment.student_id == student_id).delete(synchronize_session=False)
    session.delete(s)


# ------------------------------------------------------------- next year
def promote_students(session: Session, school_id: int, from_class_id: int, to_class_id: int, student_ids: Optional[List[int]] = None) -> dict:
    """Enrols a class's active students in a class of another academic year. The old enrolment and all marks stay as history.

    A student already enrolled in the target year is skipped. The section is kept when the new class has one of that name."""
    src = _own(session, Class, school_id, from_class_id, "Class")
    dst = _own(session, Class, school_id, to_class_id, "Class")
    if src.academic_year == dst.academic_year:
        raise PeopleError(422, "Pick a class from a different academic year. Students move between years, not within one.")
    stmt = select(Enrolment).where(Enrolment.school_id == school_id, Enrolment.class_id == src.class_id, Enrolment.status == "active")
    if student_ids is not None:
        stmt = stmt.where(Enrolment.student_id.in_(student_ids))
    sections = {x.lower(): x for x in session.scalars(select(Section.name).where(Section.class_id == dst.class_id))}
    moved = skipped = 0
    for e in session.scalars(stmt):
        if _active_enrolment(session, e.student_id, dst.academic_year) is not None:
            skipped += 1
            continue
        session.add(Enrolment(school_id=school_id, student_id=e.student_id, class_id=dst.class_id, section=sections.get((e.section or "").lower()),
                              roll_no=None, academic_year=dst.academic_year, status="active"))
        moved += 1
    session.flush()
    return dict(moved=moved, skipped=skipped)


# --------------------------------------------------------------------- list
def list_students(session: Session, school_id: int, class_id: Optional[int], section: Optional[str], year: Optional[str], status: str,
                  q: Optional[str], page: int, page_size: int, only: Optional[set] = None) -> dict:
    stmt = (select(Enrolment, Student, Class).join(Student, Student.student_id == Enrolment.student_id).join(Class, Class.class_id == Enrolment.class_id)
            .where(Enrolment.school_id == school_id))
    if only is not None:                                    # a teacher: only the students they may see
        stmt = stmt.where(Student.student_id.in_(only)) if only else stmt.where(Student.student_id == -1)
    if class_id:
        stmt = stmt.where(Enrolment.class_id == class_id)
    if section:
        stmt = stmt.where(func.lower(func.coalesce(Enrolment.section, "")) == section.lower())
    if year:
        stmt = stmt.where(Enrolment.academic_year == year)
    if status in ("active", "withdrawn"):
        stmt = stmt.where(Enrolment.status == status)
    if q and q.strip():
        like = q.strip().lower()
        stmt = stmt.where(or_(func.lower(Student.name).contains(like), func.lower(func.coalesce(Student.admission_no, "")).contains(like)))
    total = session.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = session.execute(stmt.order_by(Class.grade, func.coalesce(Enrolment.section, ""), Student.name).limit(page_size).offset((page - 1) * page_size)).all()
    items = [dict(enrolment_id=e.enrolment_id, student_id=s.student_id, name=s.name, admission_no=s.admission_no, class_id=c.class_id, grade=c.grade,
                  academic_year=e.academic_year, section=e.section, roll_no=e.roll_no, status=e.status) for e, s, c in rows]
    return dict(items=items, total=total, page=page, page_size=page_size)


# ---------------------------------------------------------------- CSV import
def _normalise_headers(fieldnames: List[str]) -> Dict[str, str]:
    found: Dict[str, str] = {}
    for raw in fieldnames or []:
        key = raw.strip().lower().replace(" ", "_")
        for canon, names in ALIASES.items():
            if key in names and canon not in found.values():
                found[raw] = canon
    return found


def run_import(session: Session, school_id: int, text: str, commit: bool) -> dict:
    """Checks every row. With commit=True the good rows are saved (the bad ones are skipped). Always returns a row-by-row report."""
    if len(text.encode("utf-8")) > MAX_BYTES:
        raise PeopleError(413, "That file is too large (5 MB at most).")
    text = text.lstrip("﻿")
    reader = csv.DictReader(io.StringIO(text))
    cols = _normalise_headers(reader.fieldnames or [])
    missing = [c for c in ("admission_no", "name", "class") if c not in cols.values()]
    if missing:
        raise PeopleError(422, "The file needs these columns: %s. Found: %s." % (", ".join(missing), ", ".join(reader.fieldnames or []) or "none"))
    default_year = current_year(session, school_id)
    classes = {(c.grade, c.academic_year): c for c in session.scalars(select(Class).where(Class.school_id == school_id))}
    rows, seen = [], {}
    counts = dict(new=0, update=0, error=0)
    for i, raw in enumerate(reader, start=2):                       # line 1 is the header
        if i - 1 > MAX_ROWS:
            raise PeopleError(413, "That file has more than %d students. Split it into smaller files." % MAX_ROWS)
        row = {cols[k]: (v or "").strip() for k, v in raw.items() if k in cols}
        if not any(row.values()):
            continue                                                # blank line
        res = dict(line=i, admission_no=row.get("admission_no", ""), name=row.get("name", ""), grade=row.get("class", ""),
                   section=row.get("section", ""), academic_year=row.get("academic_year", ""), status="error", errors=[])
        try:
            try:
                grade = int(float(row.get("class", "")))
            except ValueError:
                raise PeopleError(422, "Class must be a number from 1 to 12, not '%s'." % row.get("class", ""))
            year = row.get("academic_year") or default_year
            if year is None:
                raise PeopleError(422, "The school has no current academic year. Add one first.")
            res["academic_year"] = year
            cls = classes.get((grade, year))
            if cls is None:
                raise PeopleError(422, "Class %d does not exist in %s. Add it under Academic years, classes and sections first." % (grade, year))
            adm = row.get("admission_no", "")
            if adm and adm.lower() in seen:
                raise PeopleError(422, "Admission number %s is already on line %d of this file." % (adm, seen[adm.lower()]))
            action, _ = _plan(session, school_id, cls, adm, row.get("name", ""), row.get("section"))
            if adm:
                seen[adm.lower()] = i
            res["status"], res["class_id"] = action, cls.class_id
            if commit:
                _apply(session, school_id, cls, adm, row["name"], row.get("section"))
        except PeopleError as e:
            res["errors"].append(e.message)
            if row.get("admission_no"):
                seen.setdefault(row["admission_no"].lower(), i)
        counts[res["status"]] += 1
        rows.append(res)
    return dict(committed=commit, counts=counts, total=len(rows), rows=rows)
