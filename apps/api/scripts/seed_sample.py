"""Adds a little sample data to the demo school so every admin page and every class (I-XII) has something to show.

Additive and safe to re-run: nothing is deleted or overwritten, and every row is skipped if it already exists.
Usage: python -m scripts.seed_sample            (uses DB_URL, else the local SQLite file)
"""
from __future__ import annotations

import os
from datetime import date

from sqlalchemy import select

from app import security as sec
from app.db import get_engine, init_db, session_scope
from app.deps import Ctx
from app.models import (AcademicYear, Class, Domain, Guardian, Invitation, Membership, Section, Student, Subject,
                        TeacherAssignment, Topic, User)
from app.services import academics as acad
from app.services import curriculum as cur
from app.services import family as fam
from app.services import marks
from app.services import people

SCHOOL_ID = 1
YEAR = "2026-27"
PASSWORD = os.environ.get("DEMO_PASSWORD", "Demo-Password-2026")

SUBJECTS = {
    **{g: ["English", "Mathematics", "Environmental Studies", "Hindi"] for g in range(1, 6)},
    **{g: ["English", "Mathematics", "Science", "Social Science", "Hindi"] for g in range(6, 9)},
    11: ["English", "Physics", "Chemistry", "Mathematics"],
    12: ["English", "Physics", "Chemistry", "Mathematics"],
}
# three starter topics per subject, so a new class has something to tag marks to (weights add to 100%)
TOPICS = [("Core concepts", 0.4), ("Application", 0.35), ("Practice and revision", 0.25)]
FIRST = ["Aarav", "Diya", "Ishaan", "Meera", "Kabir", "Anaya", "Vivaan", "Saanvi", "Reyansh", "Tara", "Arjun", "Myra"]
LAST = ["Sharma", "Iyer", "Khan", "Patel", "Nair", "Singh", "Das", "Gupta", "Reddy", "Joshi", "Menon", "Bose"]
TEACHERS = [("anil.verma@demo.school", "Anil Verma"), ("meera.nair@demo.school", "Meera Nair"), ("rohan.das@demo.school", "Rohan Das")]


def user(session, email: str, name: str, role: str, student_id=None) -> User:
    u = session.scalar(select(User).where(User.email == email))
    if u is None:
        u = User(email=email, name=name, password_hash=sec.hash_password(PASSWORD), status="active")
        session.add(u)
        session.flush()
    if session.scalar(select(Membership).where(Membership.user_id == u.user_id, Membership.school_id == SCHOOL_ID, Membership.role == role)) is None:
        session.add(Membership(school_id=SCHOOL_ID, user_id=u.user_id, role=role, student_id=student_id))
        session.flush()
    return u


def main() -> None:
    engine = get_engine()
    init_db(engine)
    added = dict(classes=0, sections=0, subjects=0, students=0, teachers=0, assignments=0, parents=0, invitations=0, assessments=0)
    with session_scope(engine, bypass=True) as s:
        if s.scalar(select(AcademicYear).where(AcademicYear.school_id == SCHOOL_ID, AcademicYear.label == YEAR)) is None:
            raise SystemExit("Run `make seed` first: the demo school and its academic year %s do not exist yet." % YEAR)

        # ---- every class I-XII, with sections A and B, subjects, topics
        classes: dict[int, Class] = {}
        for g in range(1, 13):
            c = s.scalar(select(Class).where(Class.school_id == SCHOOL_ID, Class.grade == g, Class.academic_year == YEAR))
            if c is None:
                c = acad.create_class(s, SCHOOL_ID, g, YEAR, from_template=False)
                added["classes"] += 1
            classes[g] = c
            for name in ("A", "B"):
                if s.scalar(select(Section).where(Section.class_id == c.class_id, Section.name == name)) is None:
                    acad.add_section(s, SCHOOL_ID, c.class_id, name)
                    added["sections"] += 1
            for name in SUBJECTS.get(g, []):
                if s.scalar(select(Subject).where(Subject.class_id == c.class_id, Subject.name == name)) is None:
                    sub = cur.add_subject(s, SCHOOL_ID, c.class_id, name, 100)
                    added["subjects"] += 1
                    d = Domain(school_id=SCHOOL_ID, subject_id=sub.subject_id, name="Term 1", display_order=0)
                    s.add(d)
                    s.flush()
                    for t, w in TOPICS:
                        s.add(Topic(school_id=SCHOOL_ID, domain_id=d.domain_id, name=t, exam_weight=w))
            s.flush()

        # ---- a few students in every class
        by_class: dict[int, list[Student]] = {}
        for g, c in classes.items():
            have = s.scalar(select(Student.student_id).join(people.Enrolment, people.Enrolment.student_id == Student.student_id).where(people.Enrolment.class_id == c.class_id))
            for n in range(1, 5):
                adm = "S%02d%d" % (g, n)
                if people._student_by_admission(s, SCHOOL_ID, adm) is None and have is None:      # classes 9 and 10 already have students
                    people.create_student(s, SCHOOL_ID, c.class_id, adm, "%s %s" % (FIRST[(g + n * 3) % 12], LAST[(g * 5 + n) % 12]), "A" if n % 2 else "B", str(n))
                    added["students"] += 1
            s.flush()
            by_class[g] = [st for st in s.scalars(select(Student).join(people.Enrolment, people.Enrolment.student_id == Student.student_id).where(people.Enrolment.class_id == c.class_id))]

        # ---- teachers: a class teacher for some classes, subject teaching for others
        for i, (email, name) in enumerate(TEACHERS):
            fresh = s.scalar(select(User).where(User.email == email)) is None
            t = user(s, email, name, "teacher")
            added["teachers"] += fresh
            for g in range(1 + i, 13, 3):                       # each teacher takes every third class
                c = classes[g]
                if s.scalar(select(TeacherAssignment).where(TeacherAssignment.user_id == t.user_id, TeacherAssignment.class_id == c.class_id)) is None:
                    s.add(TeacherAssignment(school_id=SCHOOL_ID, user_id=t.user_id, class_id=c.class_id, is_class_teacher=(g % 2 == 1)))
                    added["assignments"] += 1
        s.flush()

        # ---- parents: two active logins (one with two children) and a few waiting invitations
        a, b = by_class[3], by_class[4]
        for email, name, kids in [("parent.iyer@demo.school", "Sunita Iyer", [a[0], b[0]]), ("parent.khan@demo.school", "Imran Khan", [by_class[7][1]])]:
            fresh = s.scalar(select(User).where(User.email == email)) is None
            p = user(s, email, name, "parent")
            added["parents"] += fresh
            for kid in kids:
                if s.scalar(select(Guardian).where(Guardian.user_id == p.user_id, Guardian.student_id == kid.student_id)) is None:
                    s.add(Guardian(school_id=SCHOOL_ID, user_id=p.user_id, student_id=kid.student_id, relationship="mother" if "Iyer" in name else "father"))
        s.flush()
        admin = s.scalar(select(User).where(User.email == "admin@demo.school"))
        waiting = [(by_class[1][0], "parent", "rahul.kumar@mail.test", "Rahul Kumar", "father"), (by_class[2][0], "parent", "pooja.das@mail.test", "Pooja Das", "mother"),
                   (by_class[5][2], "parent", "farah.ali@mail.test", "Farah Ali", "guardian"), (by_class[11][0], "student", "nikhil.v@mail.test", "Nikhil V", None)]
        for kid, role, email, name, rel in waiting:
            if s.scalar(select(Invitation).where(Invitation.school_id == SCHOOL_ID, Invitation.email == email)) is None:
                if role == "parent":
                    fam.add_guardian(s, SCHOOL_ID, admin, kid.student_id, email, name, rel)
                else:
                    fam.invite_student_login(s, SCHOOL_ID, admin, kid.student_id, email, name)
                added["invitations"] += 1
        s.flush()

        # ---- one draft assessment per new class, so Assessments is not empty
        ctx = Ctx(school_id=SCHOOL_ID, role="admin", user="Priya Sharma", user_id=admin.user_id if admin else None)
        from app.models import Assessment, AssessmentType
        typ = s.scalar(select(AssessmentType).where(AssessmentType.school_id == SCHOOL_ID, AssessmentType.name == "Class test"))
        for g in (1, 2, 3, 4, 5, 6, 7, 8, 11, 12):
            c = classes[g]
            sub = s.scalar(select(Subject).where(Subject.class_id == c.class_id, Subject.name == "Mathematics"))
            title = "Mathematics Class Test 1"
            if sub is None or typ is None or s.scalar(select(Assessment).where(Assessment.class_id == c.class_id, Assessment.title == title)):
                continue
            tops = list(s.scalars(select(Topic).join(Domain, Domain.domain_id == Topic.domain_id).where(Domain.subject_id == sub.subject_id)))
            if not tops:
                continue
            marks.create_assessment(s, ctx, c.class_id, sub.subject_id, typ.type_id, title, date(2026, 11, 10), 20, None, [(t.topic_id, round(20 * t.exam_weight, 2)) for t in tops])
            added["assessments"] += 1
    print("added:", ", ".join("%s %d" % (k, v) for k, v in added.items()))


if __name__ == "__main__":
    main()
