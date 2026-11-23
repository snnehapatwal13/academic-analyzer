"""SYNTHETIC TEST DATA - a larger school for testing the analyzer: Classes 6-10, sections A and B, 25 students per section (250 students),
6 subjects per class, 5 chapters (one topic each) per subject, four assessments that are shown to the system plus a held-out final exam.

  python -m scripts.school250 gen      write the seven CSV files to pilot/school250/ (same seed gives the same files)
  python -m scripts.school250 enrich   add practice tasks, requests, teachers and invitations to a loaded school (load runs it too)
  python -m scripts.school250 load     build data/school250.db from those files, recompute, then run a blind test against the held-out final
                                       (use --reset to rebuild). Never touches the demo or pilot database.

Everything here is invented. It says nothing about how real students perform.
"""
from __future__ import annotations

import csv
import os
import random
import statistics
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "pilot" / "school250"
os.environ.setdefault("DB_URL", "sqlite:///%s" % (ROOT / "data" / "school250.db"))
(ROOT / "data").mkdir(exist_ok=True)

YEAR, GRADES, SECTIONS, PER_SECTION = "2026-27", (6, 7, 8, 9, 10), ("A", "B"), 25
PASSWORD = os.environ.get("DEMO_PASSWORD", "Demo-Password-2026")
BOYS = "Aarav Arjun Vivaan Aditya Reyansh Krish Ishaan Kabir Rohan Dev Yash Harsh Nikhil Karan Manav Rahul Siddharth Tanmay Veer Pranav Ayaan Dhruv Kunal Lakshya Neel".split()
GIRLS = "Ananya Diya Saanvi Aadhya Myra Kavya Ishita Riya Meera Tara Navya Pooja Sneha Anika Prisha Aisha Kiara Nisha Radhika Sara Tanvi Vidhi Zoya Pari Mahi".split()
LAST = "Sharma Verma Gupta Singh Patel Reddy Nair Iyer Khan Joshi Mehta Das Bose Kapoor Malhotra Chopra Rao Menon Pillai Bhatt Desai Jain Agarwal Saxena Tiwari".split()
PROFILES = ["excellent"] * 4 + ["good"] * 6 + ["average"] * 6 + ["below_average"] * 3 + ["poor"] * 2 + ["declining", "improving", "weak_in_one_subject", "strong_but_weak_topics"]
BASE = {"excellent": (88, 96), "good": (72, 83), "average": (52, 66), "below_average": (36, 48), "poor": (18, 30),
        "declining": (70, 82), "improving": (40, 50), "weak_in_one_subject": (70, 82), "strong_but_weak_topics": (82, 92)}
WEIGHTS = (25, 20, 20, 20, 15)                                   # percent of the final paper per chapter; adds to 100
# assessment code -> (type name in the app, title, date, chapters covered (index), marks per chapter, order)
ASSESS = [("T1", "Class test", "Unit Test 1", date(2026, 7, 20), (0, 1), 10),
          ("T2", "Class test", "Weekly Test 2", date(2026, 8, 24), (1, 2), 10),
          ("T3", "Class test", "Unit Test 3", date(2026, 9, 21), (2, 3), 10),
          ("HY", "Half Yearly", "Half-Yearly Exam", date(2026, 10, 12), (0, 1, 2, 3), 15),
          ("FINAL", "Yearly", "Final Exam", date(2027, 3, 10), (0, 1, 2, 3, 4), None)]
FINAL_DATE = date(2027, 3, 10)

# (chapter, topic) x5 for each subject and grade. One topic per chapter.
C = {
 "Mathematics": {
  6: ["Knowing Our Numbers|Place value and comparing numbers", "Fractions|Adding and comparing fractions", "Ratio and Proportion|Unitary method", "Basic Geometry|Angles and lines", "Data Handling|Pictographs and bar graphs"],
  7: ["Integers|Operations on integers", "Fractions and Decimals|Multiplying decimals", "Simple Equations|Solving one-step equations", "Triangles|Angle sum property", "Perimeter and Area|Area of parallelogram"],
  8: ["Rational Numbers|Properties of rational numbers", "Linear Equations|Solving linear equations", "Understanding Quadrilaterals|Properties of quadrilaterals", "Data Handling|Bar graphs and pie charts", "Squares and Square Roots|Finding square roots"],
  9: ["Number Systems|Irrational numbers", "Polynomials|Factorisation", "Coordinate Geometry|Plotting points", "Linear Equations in Two Variables|Graphs of linear equations", "Triangles|Congruence of triangles"],
  10: ["Real Numbers|Euclid's division lemma", "Polynomials|Zeroes of a polynomial", "Quadratic Equations|Roots by factorisation", "Arithmetic Progressions|nth term of an AP", "Triangles|Similar triangles"]},
 "Science": {
  6: ["Food|Components of food", "Materials Around Us|Sorting materials", "Motion and Measurement|Measuring length", "Light and Shadows|Transparent and opaque objects", "Getting to Know Plants|Parts of a plant"],
  7: ["Nutrition in Plants|Photosynthesis", "Heat|Conduction and convection", "Acids, Bases and Salts|Indicators", "Motion and Time|Speed", "Respiration|Breathing in organisms"],
  8: ["Force and Pressure|Pressure in liquids and gases", "Friction|Factors affecting friction", "Sound|Pitch and loudness", "Cell Structure|Plant and animal cells", "Combustion and Flame|Types of combustion"],
  9: ["Matter in Our Surroundings|States of matter", "Atoms and Molecules|Mole concept", "Motion|Equations of motion", "Force and Laws of Motion|Newton's laws", "Tissues|Plant and animal tissues"],
  10: ["Chemical Reactions|Balancing equations", "Acids, Bases and Salts|pH scale", "Life Processes|Nutrition and respiration", "Electricity|Ohm's law", "Light|Refraction through a lens"]},
 "English": {
  6: ["Prose|Reading comprehension", "Poetry|Rhyme and rhythm", "Grammar|Nouns and pronouns", "Writing|Paragraph writing", "Letters|Informal letters"],
  7: ["Prose|Reading comprehension", "Poetry|Poetic devices", "Grammar|Tenses", "Writing|Notice writing", "Letters|Formal letters"],
  8: ["Prose|Inference questions", "Poetry|Theme and tone", "Grammar|Active and passive voice", "Writing|Article writing", "Letters|Letters to the editor"],
  9: ["Beehive Prose|Character analysis", "Beehive Poems|Figures of speech", "Grammar|Reported speech", "Writing|Story writing", "Moments|Short story analysis"],
  10: ["First Flight Prose|Theme analysis", "First Flight Poems|Poetic devices", "Grammar|Modals and tenses", "Writing|Analytical paragraph", "Footprints Without Feet|Short story analysis"]},
 "Hindi": {
  6: ["Varnamala|Swar aur vyanjan", "Gadya|Pathan aur bodh", "Vyakaran|Sangya aur sarvanam", "Patra Lekhan|Anaupcharik patra", "Kavita|Bhavarth"],
  7: ["Gadya|Pathan aur bodh", "Kavita|Bhavarth", "Vyakaran|Kriya aur visheshan", "Nibandh|Anuchhed lekhan", "Patra Lekhan|Aupcharik patra"],
  8: ["Gadya|Kahani vishleshan", "Kavita|Kavya saundarya", "Vyakaran|Sandhi aur samas", "Nibandh|Nibandh lekhan", "Patra Lekhan|Aupcharik patra"],
  9: ["Kshitij Gadya|Patra vishleshan", "Kshitij Kavya|Kavya saundarya", "Vyakaran|Muhavare aur lokoktiyan", "Rachnatmak Lekhan|Anuchhed", "Sparsh|Kahani vishleshan"],
  10: ["Kshitij Gadya|Patra vishleshan", "Kshitij Kavya|Pad vyakhya", "Vyakaran|Ras aur alankar", "Rachnatmak Lekhan|Nibandh", "Kritika|Kahani vishleshan"]},
 "Social Science": {
  6: ["History|Early humans", "Geography|The Earth in the solar system", "Civics|Diversity and discrimination", "Maps|Reading maps", "Government|Local government"],
  7: ["History|The Delhi Sultans", "Geography|Environment", "Civics|Equality", "Resources|Natural resources", "Markets|Markets around us"],
  8: ["History|Colonial rule in India", "Geography|Resources", "Civics|The Indian Constitution", "Judiciary|The role of courts", "Agriculture|Types of farming"],
  9: ["History|The French Revolution", "Geography|India: size and location", "Political Science|What is democracy", "Economics|The story of Palampur", "Population|Population of India"],
  10: ["History|Nationalism in Europe", "Geography|Resources and development", "Political Science|Power sharing", "Economics|Development", "Money|Money and credit"]},
 "Computer Science": {
  6: ["Computer Basics|Parts of a computer", "Input and Output|Input and output devices", "Operating System|Files and folders", "Word Processing|Formatting text", "Internet Safety|Staying safe online"],
  7: ["Computer Memory|Types of memory", "Software|System and application software", "Spreadsheets|Simple formulas", "Presentations|Slide design", "Internet|Search and email"],
  8: ["Networks|Types of networks", "HTML Basics|Tags and attributes", "Spreadsheets|Charts", "Scratch Programming|Loops and conditions", "Cyber Safety|Digital footprint"],
  9: [], 10: []},
 "Information Technology": {
  6: [], 7: [], 8: [],
  9: ["Digital Documentation|Styles and templates", "Electronic Spreadsheet|Formulas and functions", "Database Management|Tables and queries", "Web Applications|Online forms", "Cyber Ethics|Responsible use"],
  10: ["Digital Documentation|Mail merge", "Electronic Spreadsheet|Data analysis", "Database Management|Queries and reports", "Web Applications|Web authoring", "Cyber Ethics|Privacy and security"]},
}
CODE = {"Mathematics": "MAT", "Science": "SCI", "English": "ENG", "Hindi": "HIN", "Social Science": "SST", "Computer Science": "CSC", "Information Technology": "INT"}
TEACHERS = "Mrs. Rekha Nair|Mr. Suresh Patel|Ms. Anjali Menon|Mr. Vikram Rao|Mrs. Kavita Joshi|Mr. Imran Khan|Ms. Deepa Iyer|Mr. Arun Bose".split("|")


def subjects_for(grade: int):
    return [s for s, g in C.items() if g[grade]]


def w(path: Path, header, rows):
    with open(path, "w", newline="") as f:
        cw = csv.writer(f)
        cw.writerow(header)
        cw.writerows(rows)


def generate() -> dict:
    rnd = random.Random(2026)
    OUT.mkdir(parents=True, exist_ok=True)
    students, used = [], set()
    for g in GRADES:
        for sec in SECTIONS:
            profs = PROFILES[:]
            rnd.shuffle(profs)
            for roll in range(1, PER_SECTION + 1):
                while True:
                    male = rnd.random() < 0.5
                    name = "%s %s" % (rnd.choice(BOYS if male else GIRLS), rnd.choice(LAST))
                    if name not in used:
                        used.add(name)
                        break
                students.append(dict(student_id="S%02d%s%02d" % (g, sec, roll), name=name, roll_no=roll, admission_no="ADM26%02d%s%02d" % (g, sec, roll),
                                     grade=g, section=sec, gender="Male" if male else "Female", session=YEAR, profile=profs[roll - 1]))
    w(OUT / "school_information.csv", ["school_name", "board", "academic_session", "classes", "sections_per_class", "students_per_section", "total_students", "note"],
      [["Synthetic Test School", "CBSE", YEAR, "6-10", len(SECTIONS), PER_SECTION, len(students), "SYNTHETIC TEST DATA - invented, not real students"]])
    w(OUT / "students.csv", ["student_id", "name", "roll_no", "admission_no", "class", "section", "gender", "academic_session", "synthetic_profile"],
      [[s["student_id"], s["name"], s["roll_no"], s["admission_no"], s["grade"], s["section"], s["gender"], s["session"], s["profile"]] for s in students])
    w(OUT / "classes_sections.csv", ["class", "section", "academic_session", "students"], [[g, sec, YEAR, PER_SECTION] for g in GRADES for sec in SECTIONS])

    subj_rows, topic_rows, topics = [], [], {}                      # topics[(grade, subject)] = [(chapter, topic)]
    t = 0
    for g in GRADES:
        for sub in subjects_for(g):
            sid = "SUB-%d-%s" % (g, CODE[sub])
            subj_rows.append([sid, sub, "%s%d" % (CODE[sub], g), g, 100, 33, TEACHERS[t % len(TEACHERS)]])
            t += 1
            pairs = [tuple(x.split("|")) for x in C[sub][g]]
            topics[(g, sub)] = pairs
            for i, (ch, tp) in enumerate(pairs):
                topic_rows.append([sid, g, sub, i + 1, ch, tp, WEIGHTS[i]])
    w(OUT / "subjects.csv", ["subject_id", "subject_name", "subject_code", "class", "maximum_marks", "passing_marks", "subject_teacher"], subj_rows)
    w(OUT / "chapters_topics.csv", ["subject_id", "class", "subject_name", "chapter_no", "chapter", "topic", "final_paper_weight_percent"], topic_rows)

    assess_rows, plan = [], {}                                      # plan[(grade, subject, code)] = {chapter index: max}
    for g in GRADES:
        for sub in subjects_for(g):
            for code, typ, title, on, chapters, per in ASSESS:
                mx = {i: (per if per else WEIGHTS[i]) for i in chapters}
                plan[(g, sub, code)] = mx
                assess_rows.append(["%s-%d-%s" % (code, g, CODE[sub]), "SUB-%d-%s" % (g, CODE[sub]), g, sub, typ, title, on.isoformat(),
                                    "; ".join(topics[(g, sub)][i][0] for i in chapters), sum(mx.values()),
                                    "held out from predictions" if code == "FINAL" else "input to predictions"])
    w(OUT / "assessments.csv", ["assessment_id", "subject_id", "class", "subject_name", "assessment_type", "title", "date", "chapters_covered", "maximum_marks", "use"], assess_rows)

    diff = {(g, sub, i): rnd.gauss(0, 6) for g in GRADES for sub in subjects_for(g) for i in range(5)}
    rows, truth = [], {}
    for s in students:
        p = s["profile"]
        base = rnd.uniform(*BASE[p])
        weak_sub = rnd.choice(subjects_for(s["grade"])) if p == "weak_in_one_subject" else None
        for sub in subjects_for(s["grade"]):
            off = rnd.gauss(0, 5) - (32 if sub == weak_sub else 0)
            weak_topics = set(rnd.sample(range(5), 2)) if p == "strong_but_weak_topics" else set()
            for ai, (code, typ, title, on, chapters, per) in enumerate(ASSESS):
                slope = {"declining": -6, "improving": 6}.get(p, 0) * ai
                absent = code != "FINAL" and rnd.random() < 0.01
                for i in chapters:
                    mx = plan[(s["grade"], sub, code)][i]
                    pct = min(100, max(0, base + off + slope + diff[(s["grade"], sub, i)] + (-40 if i in weak_topics else 0) + rnd.gauss(0, 6)))
                    got = 0.0 if absent else min(mx, round(pct / 100 * mx * 2) / 2)
                    truth[(s["student_id"], sub, code, i)] = (got, mx, absent)
                    ch, tp = topics[(s["grade"], sub)][i]
                    rows.append([s["student_id"], s["name"], s["roll_no"], s["grade"], s["section"], sub, ch, tp, typ, title, on.isoformat(), mx,
                                 "" if absent else got, "" if absent else round(100 * got / mx, 1), "ABSENT" if absent else ("Pass" if got / mx >= 0.33 else "Fail")])
    w(OUT / "student_marks.csv", ["student_id", "name", "roll_no", "class", "section", "subject", "chapter", "topic", "assessment_type", "assessment_title",
                                  "assessment_date", "maximum_marks", "marks_obtained", "percentage", "passing_status"], rows)
    print("wrote %d students, %d subject rows, %d mark rows to %s" % (len(students), len(subj_rows), len(rows), OUT))
    return dict(students=students, topics=topics, plan=plan, truth=truth)


def load(reset: bool) -> None:
    from sqlalchemy import select
    from app import security as sec
    from app.config import load_config, seed_assessment_types
    from app.db import Base, get_engine, init_db, session_scope
    from app.deps import Ctx
    from app.models import (Assessment, AssessmentType, Class, Domain, Enrolment, Guardian, Membership, PredictionRecord, School, Score, Student, Subject,
                            TeacherAssignment, Topic, User)
    from app.services import curriculum, marks, people, sheets
    from app.services.academics import add_section, ensure_academic_year
    from app.services.pipeline import run_school

    d = generate()
    students, topics, plan = d["students"], d["topics"], d["plan"]
    engine = get_engine()
    if reset:
        Base.metadata.drop_all(engine)
    init_db(engine)
    with session_scope(engine, bypass=True) as session:
        if session.scalar(select(School).where(School.name.like("Synthetic Test School%"))):
            raise SystemExit("Already loaded. Run with --reset to rebuild.")
        school = School(name="Synthetic Test School (invented data)", board="CBSE", academic_year_start=date(2026, 4, 1))
        session.add(school)
        session.flush()
        sid = school.school_id
        ensure_academic_year(session, sid, YEAR)
        seed_assessment_types(session, sid)
        load_config(session, sid)
        ctx = Ctx(school_id=sid, role="admin", user="Test data loader")
        classes, subs, tids, stu_ids = {}, {}, {}, {}
        for g in GRADES:
            cls = Class(school_id=sid, grade=g, academic_year=YEAR)
            session.add(cls)
            session.flush()
            classes[g] = cls.class_id
            for sc in SECTIONS:
                add_section(session, sid, cls.class_id, sc)
            for sub in subjects_for(g):
                s = curriculum.add_subject(session, sid, cls.class_id, sub, 100)
                subs[(g, sub)] = s.subject_id
                for i, (ch, tp) in enumerate(topics[(g, sub)]):
                    dom = Domain(school_id=sid, subject_id=s.subject_id, name=ch, display_order=i)
                    session.add(dom)
                    session.flush()
                    t = Topic(school_id=sid, domain_id=dom.domain_id, name=tp, exam_weight=WEIGHTS[i] / 100.0)
                    session.add(t)
                    session.flush()
                    tids[(g, sub, i)] = t.topic_id
        for s in students:
            st = people.create_student(session, sid, classes[s["grade"]], s["admission_no"], s["name"], s["section"])
            stu_ids[s["student_id"]] = st.student_id
            session.flush()
            session.query(Enrolment).filter(Enrolment.student_id == st.student_id).update({"roll_no": str(s["roll_no"])})
        by_adm = {s["admission_no"]: s for s in students}
        types = {t.name: t.type_id for t in session.scalars(select(AssessmentType).where(AssessmentType.school_id == sid))}
        truth = d["truth"]
        n = 0
        for g in GRADES:
            for sub in subjects_for(g):
                for code, typ, title, on, chapters, per in ASSESS[:4]:
                    mx = plan[(g, sub, code)]
                    pl = [(tids[(g, sub, i)], mx[i]) for i in chapters]
                    a = marks.create_assessment(session, ctx, classes[g], subs[(g, sub)], types[typ], "%s - %s" % (title, sub), on, sum(mx.values()), None, pl)
                    names = [topics[(g, sub)][i][1] for i in range(5)]
                    lines = ["admission_no," + ",".join('"%s"' % x for x in names) + ",absent"]
                    for s in students:
                        if s["grade"] != g:
                            continue
                        cells, ab = [], False
                        for i in range(5):
                            v = truth.get((s["student_id"], sub, code, i))
                            if v is None:
                                cells.append("")
                            else:
                                ab = ab or v[2]
                                cells.append("" if v[2] else repr(v[0]))
                        lines.append("%s,%s,%s" % (s["admission_no"], ",".join(cells), "YES" if ab else "NO"))
                    res = sheets.import_marks(session, ctx, a["id"], "\n".join(lines), commit=True)
                    bad = [r for r in res.get("rows", []) if r.get("errors")]
                    if bad:
                        raise SystemExit("%s %s class %d rejected rows: %s" % (code, sub, g, bad[0]))
                    sheets.publish(session, ctx, a["id"])
                    n += 1
        print("published %d assessment sheets" % n)

        def user(email, name, role, student=None, guardian_of=None, assign=None):
            u = User(email=email, name=name, password_hash=sec.hash_password(PASSWORD), status="active")
            session.add(u)
            session.flush()
            session.add(Membership(school_id=sid, user_id=u.user_id, role=role, student_id=student))
            if assign:
                session.add(TeacherAssignment(school_id=sid, user_id=u.user_id, class_id=assign, is_class_teacher=False))
            if guardian_of:
                session.add(Guardian(school_id=sid, user_id=u.user_id, student_id=guardian_of, relationship="father"))
        session.add(User(email="owner@school250.test", name="Platform Owner", password_hash=sec.hash_password(PASSWORD), is_super_admin=True, status="active"))
        user("admin@school250.test", "School Admin", "school_admin")
        user("teacher8@school250.test", "Class 8 Teacher", "teacher", assign=classes[8])
        logins = ["owner@school250.test", "admin@school250.test", "teacher8@school250.test"]
        pick = {}
        for s in students:
            if s["grade"] == 8 and s["section"] == "A" and s["profile"] in ("excellent", "poor", "declining") and s["profile"] not in pick:
                pick[s["profile"]] = s
        for prof, s in pick.items():
            user("student.%s@school250.test" % prof, "Student (%s)" % prof, "student", student=stu_ids[s["student_id"]])
            user("parent.%s@school250.test" % prof, "Parent (%s)" % prof, "parent", guardian_of=stu_ids[s["student_id"]])
            logins += ["student.%s@school250.test" % prof, "parent.%s@school250.test" % prof]
            print("  %-10s -> %s (%s, class 8%s, roll %d)" % (prof, s["name"], s["student_id"], s["section"], s["roll_no"]))
        rep = run_school(session, sid)
        print("recomputed %d students (errors %d)" % (rep.students, len(rep.errors)))
        preds = {(p.student_id, p.subject_id): (p.predicted, p.low, p.high) for p in session.scalars(
            select(PredictionRecord).where(PredictionRecord.school_id == sid, PredictionRecord.scenario == "official")) if p.subject_id is not None}
        # held-out finals, delivered the way the ERP sync would
        sums = defaultdict(float)
        for g in GRADES:
            for sub in subjects_for(g):
                a = Assessment(school_id=sid, class_id=classes[g], subject_id=subs[(g, sub)], type_id=types["Yearly"], title="Final Exam - %s" % sub, date=FINAL_DATE,
                               max_marks=100.0, erp_exam_ref="FINAL-%d-%s" % (g, CODE[sub]), status="published")
                session.add(a)
                session.flush()
                for s in students:
                    if s["grade"] != g:
                        continue
                    tot = 0.0
                    for i in range(5):
                        got, mx, ab = truth[(s["student_id"], sub, "FINAL", i)]
                        session.add(Score(school_id=sid, student_id=stu_ids[s["student_id"]], assessment_id=a.assessment_id, topic_id=tids[(g, sub, i)],
                                          marks_obtained=got, max_marks=mx, absent_flag=False))
                        tot += got
                    sums[(s["student_id"], subs[(g, sub)])] = tot
        session.flush()
        prof = {s["student_id"]: s["profile"] for s in students}
        inv = {v: k for k, v in stu_ids.items()}
        errs, inside, per_prof = [], 0, defaultdict(list)
        out = [["student_id", "profile", "subject_id", "predicted", "low", "high", "actual_pct", "error", "inside_range"]]
        for (stu, sub_id), (pr, lo, hi) in preds.items():
            act = sums.get((inv[stu], sub_id))
            if act is None:
                continue
            errs.append(abs(pr - act))
            per_prof[prof[inv[stu]]].append(abs(pr - act))
            inside += lo <= act <= hi
            out.append([inv[stu], prof[inv[stu]], sub_id, round(pr, 1), round(lo, 1), round(hi, 1), round(act, 1), round(pr - act, 1), "yes" if lo <= act <= hi else "no"])
        (OUT / "results").mkdir(exist_ok=True)
        with open(OUT / "results" / "prediction_vs_actual.csv", "w", newline="") as f:
            csv.writer(f).writerows(out)
    print("\nBlind test on %d student-subject predictions (made from T1, T2, T3 and the half-yearly only)" % len(errs))
    print("mean error %.1f pts, median %.1f, max %.1f, actual inside predicted range %d/%d" % (statistics.mean(errs), statistics.median(errs), max(errs), inside, len(errs)))
    for p, e in sorted(per_prof.items()):
        print("  %-24s mean error %.1f pts (%d)" % (p, statistics.mean(e), len(e)))
    print("\nlogins (password %s):\n  %s" % (PASSWORD, "\n  ".join(logins)))


def enrich() -> None:
    """Add day-to-day activity on top of a loaded school so every screen has something to show: practice tasks in each state,
    student requests (pending, approved, declined), more teachers, waiting invitations and notifications. Uses the app's own services."""
    from sqlalchemy import select
    from app import security as sec
    from app.db import get_engine, session_scope
    from app.models import (Class, Enrolment, Intervention, Membership, PredictionRecord, Recommendation, Score, Section, Student, StudentRequest, Subject,
                            TeacherAssignment, Topic, User)
    from app.services import family, interventions as iv_svc, notifications, requests_svc

    engine = get_engine()
    with session_scope(engine, bypass=True) as session:
        sid = session.scalar(select(Class.school_id).limit(1))
        if sid is None:
            raise SystemExit("Load the school first: python -m scripts.school250 load")
        if session.scalar(select(Intervention.intervention_id).limit(1)):
            raise SystemExit("Already enriched. Run load --reset first to start over.")
        classes = {c.grade: c for c in session.scalars(select(Class).where(Class.school_id == sid))}
        teacher = "teacher8@school250.test"

        # 1. more teachers: one class teacher per grade, plus a section-B teacher for class 8
        def add_teacher(email, name, grade, section=None):
            u = session.scalar(select(User).where(User.email == email))
            if u is None:
                u = User(email=email, name=name, password_hash=sec.hash_password(PASSWORD), status="active")
                session.add(u)
                session.flush()
                session.add(Membership(school_id=sid, user_id=u.user_id, role="teacher"))
            sec_id = None
            if section:
                sec_id = session.scalar(select(Section.section_id).where(Section.class_id == classes[grade].class_id, Section.name == section))
            session.add(TeacherAssignment(school_id=sid, user_id=u.user_id, class_id=classes[grade].class_id, section_id=sec_id, is_class_teacher=bool(section)))
        for g, nm in ((6, "Meera Kulkarni"), (7, "Sanjay Rao"), (9, "Farah Sheikh"), (10, "Rohit Bansal")):
            add_teacher("teacher%d@school250.test" % g, "%s (Class %d teacher)" % (nm, g), g)
        add_teacher("teacher8b@school250.test", "Anita Nair (Class 8, Section B)", 8, "B")
        session.flush()

        # 2. practice tasks: open recommendations of the weakest students, moved through the loop
        def open_recs(grade, limit):
            rows = session.execute(
                select(Recommendation, Student).join(Student, Student.student_id == Recommendation.student_id)
                .join(Enrolment, (Enrolment.student_id == Student.student_id) & (Enrolment.status == "active"))
                .where(Recommendation.school_id == sid, Recommendation.status == "open", Recommendation.topic_id.is_not(None),
                       Recommendation.action_type.in_(("weak", "ni")), Enrolment.class_id == classes[grade].class_id)
                .order_by(Recommendation.priority_rank.asc().nulls_last(), Recommendation.rec_id)).all()
            seen, out = set(), []
            for rec, st in rows:                        # one task per student so the list reads like real use
                if st.student_id in seen:
                    continue
                seen.add(st.student_id)
                out.append(rec)
                if len(out) == limit:
                    break
            return out
        made = []
        for rec in open_recs(8, 14):
            made.append(iv_svc.assign(session, sid, rec.rec_id, teacher))
        for g in (6, 7, 9, 10):
            for rec in open_recs(g, 3):
                made.append(iv_svc.assign(session, sid, rec.rec_id, "teacher%d@school250.test" % g))
        c8 = made[:14]
        for iv in c8[4:12]:
            iv_svc.start(session, sid, iv.intervention_id)               # 8 in progress
        for iv in c8[8:12]:
            iv_svc.complete(session, sid, iv.intervention_id)            # 4 finished, reassessment waiting to be marked
        for iv, (got, mx) in zip(c8[10:12], ((11, 15), (6, 15))):
            iv_svc.record_result(session, sid, iv.intervention_id, got, mx)   # 2 reassessed, loop closed
        session.flush()

        # 3. student requests from class 8 and a few from other classes
        asked = {iv.student_id for iv in made}                           # students already on practice ask about a different topic
        msgs = ["I did not understand this chapter. Can you help?", "I would like to try a short test on this to check myself.",
                "I lost marks here in the last test and want to fix it.", "Can I get extra practice before the next exam?"]
        def candidates(grade):
            q = (select(Score.student_id, Score.topic_id).join(Enrolment, (Enrolment.student_id == Score.student_id) & (Enrolment.status == "active"))
                 .where(Score.school_id == sid, Enrolment.class_id == classes[grade].class_id, Score.marks_obtained < Score.max_marks * 0.5).distinct()
                 .order_by(Score.student_id, Score.topic_id))
            seen, out = set(), []
            for stu, top in session.execute(q).all():
                if stu not in seen:
                    seen.add(stu)
                    out.append((stu, top))
            return out
        reqs = []
        pool8 = [c for c in candidates(8) if c[0] not in asked][:10]
        for i, (stu, top) in enumerate(pool8):
            reqs.append(requests_svc.create_request(session, sid, stu, top, requests_svc.KINDS[i % 2], msgs[i % 4]))
        for g in (6, 7, 9, 10):
            for stu, top in candidates(g)[:2]:
                reqs.append(requests_svc.create_request(session, sid, stu, top, requests_svc.KINDS[0], msgs[0]))
        session.flush()
        for r in reqs[:3]:
            requests_svc.decide(session, sid, r.request_id, True, teacher)
        for r, why in zip(reqs[3:5], ("This topic is covered in class next week. Please ask again after that.", "Please finish your current practice first.")):
            requests_svc.decide(session, sid, r.request_id, False, teacher, why)

        # 4. invitations still waiting, so the admin has something in Invitations
        stu = session.scalars(select(Student).where(Student.school_id == sid).order_by(Student.student_id.desc()).limit(6)).all()
        admin = session.scalar(select(User).where(User.email == "admin@school250.test"))
        for i, st in enumerate(stu):
            if i % 2 == 0:
                family.add_guardian(session, sid, admin, st.student_id, "parent.new%d@school250.test" % i, "Parent of %s" % st.name, "mother")
            else:
                family.invite_student_login(session, sid, admin, st.student_id, "student.new%d@school250.test" % i, st.name)

        # 5. notifications: high-risk alerts for the class 8 teacher and the admin, plus one for each practice request
        high = [r[0] for r in session.execute(select(PredictionRecord.student_id).where(PredictionRecord.school_id == sid, PredictionRecord.risk == "High",
                                                                                         PredictionRecord.scenario == "official").distinct()).all()]
        notifications.notify_high_risk(session, sid, high[:40])
        print("added: %d practice tasks, %d requests (3 approved, 2 declined, rest pending), 5 teachers, 6 waiting invitations" % (len(made), len(reqs)))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "gen"
    if cmd == "gen":
        generate()
    elif cmd == "load":
        load("--reset" in sys.argv)
        enrich()
    elif cmd == "enrich":
        enrich()
    else:
        raise SystemExit(__doc__)
