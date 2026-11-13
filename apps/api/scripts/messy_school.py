"""Stress the app with a messy school: the awkward data real schools have and the demo school does not.

    DB_URL=sqlite:////tmp/messy.db python -m scripts.messy_school

Builds its own school (never touches existing ones) with students who have no marks, only absences, one assessment, perfect or zero
scores, withdrawn or unenrolled students, long and non-Latin names, no section, a zero-mark question part and marks above the
maximum; a subject with no topics, a topic never assessed, a draft, a future-dated and a planned-only assessment, an empty class
and a one-student class. Then it recomputes everyone and calls every read-only API endpoint as admin, teacher, student and parent,
and reports every server error (5xx) and every number that is NaN or infinite. Exit code 1 if anything is found.
"""
from __future__ import annotations

import argparse
import math
import random
import sys
from datetime import date, timedelta

from sqlalchemy import select

from app.config import seed_assessment_types
from app.db import get_engine, init_db, session_scope
from app.models import (Assessment, Class, Domain, Enrolment, MarkDraft, School, Score, Section, Student, Subject, Topic)
from app.services.pipeline import run_school


SECRET = "ZZ-SECRET-STUDENT"


def build(n_normal: int = 40, seed: int = 11) -> dict:
    rng = random.Random(seed)
    ids: dict = {"groups": {}}
    with session_scope(bypass=True) as s:
        school = School(name="Messy school", board="CBSE", academic_year_start=date(2026, 4, 1))
        s.add(school)
        s.flush()
        sid = ids["school"] = school.school_id
        cls10 = Class(school_id=sid, grade=10, academic_year="2026-27")
        cls9 = Class(school_id=sid, grade=9, academic_year="2026-27")      # no students at all
        cls8 = Class(school_id=sid, grade=8, academic_year="2026-27")      # exactly one student
        s.add_all([cls10, cls9, cls8])
        s.flush()
        ids["class10"], ids["class9"], ids["class8"] = cls10.class_id, cls9.class_id, cls8.class_id
        for nm in "ABC":
            s.add(Section(school_id=sid, class_id=cls10.class_id, name=nm))
        types = seed_assessment_types(s, sid)
        s.flush()

        def subject(cls, name, domains):
            sub = Subject(school_id=sid, class_id=cls.class_id, name=name, final_max_marks=100)
            s.add(sub)
            s.flush()
            tops = []
            for d, count in enumerate(domains):
                dom = Domain(school_id=sid, subject_id=sub.subject_id, name="%s domain %d" % (name, d + 1), display_order=d)
                s.add(dom)
                s.flush()
                for t in range(count):
                    top = Topic(school_id=sid, domain_id=dom.domain_id, name="%s topic %d.%d" % (name, d + 1, t + 1), exam_weight=1.0 / max(count, 1))
                    s.add(top)
                    s.flush()
                    tops.append(top.topic_id)
            return sub, tops

        maths, m_tops = subject(cls10, "Mathematics", [3, 3])
        science, s_tops = subject(cls10, "Science", [4])
        english, e_tops = subject(cls10, "English", [3])          # e_tops[2] is never assessed
        empty_sub, _ = subject(cls10, "Empty subject", [])        # a subject with no topics at all
        small, small_tops = subject(cls8, "Class 8 maths", [2])
        ids.update(maths=maths.subject_id, science=science.subject_id, english=english.subject_id, empty_subject=empty_sub.subject_id)

        # ---- assessments
        def assessment(cls, sub, title, when, status="published", plan=None, type_name="Class test"):
            a = Assessment(school_id=sid, class_id=cls.class_id, subject_id=sub.subject_id, type_id=types[type_name].type_id, title=title,
                           date=when, max_marks=20, status=status, plan=plan)
            s.add(a)
            s.flush()
            return a

        base = date(2026, 6, 1)
        pub = []
        for k in range(6):
            pub.append((assessment(cls10, maths, "Maths %d" % (k + 1), base + timedelta(days=21 * k)), m_tops, k))
        for k in range(2):
            pub.append((assessment(cls10, science, "Science %d" % (k + 1), base + timedelta(days=30 * k)), s_tops, k))
        pub.append((assessment(cls10, english, "English 1", base), e_tops[:2], 0))
        draft = assessment(cls10, maths, "Maths draft", base + timedelta(days=200), status="draft")
        future = assessment(cls10, maths, "Maths future", date.today() + timedelta(days=90))
        planned = assessment(cls10, science, "Science planned", date.today() + timedelta(days=30), plan=[[s_tops[0], 5], [s_tops[1], 5]])
        whole = assessment(cls10, english, "English whole-paper", base + timedelta(days=60))        # one score row with no topic
        ids.update(draft=draft.assessment_id, future=future.assessment_id, planned=planned.assessment_id, whole=whole.assessment_id)
        small_a = assessment(cls8, small, "Class 8 test", base)

        # ---- students
        def student(label, name=None, section="A", cls=cls10, status="active", enrol=True, group="normal"):
            st = Student(school_id=sid, erp_student_ref="M-%s" % label, name=name or "Student %s" % label, admission_no="M/%s" % label)
            s.add(st)
            s.flush()
            if enrol:
                s.add(Enrolment(school_id=sid, student_id=st.student_id, class_id=cls.class_id, section=section, academic_year="2026-27", status=status))
            ids["groups"].setdefault(group, []).append(st.student_id)
            return st.student_id

        def put(student_id, assessment_obj, topic_id, marks, mx=5.0, absent=False):
            s.add(Score(school_id=sid, student_id=student_id, assessment_id=assessment_obj.assessment_id, topic_id=topic_id,
                        marks_obtained=marks, max_marks=mx, absent_flag=absent))

        def tagged(tops, k):
            return [tops[(k * 2 + j) % len(tops)] for j in range(3)]

        def fill(student_id, ability, only=None, absent=False, fixed=None):
            for a, tops, k in pub:
                if only is not None and a.assessment_id not in only:
                    continue
                for t in tagged(tops, k):
                    m = fixed if fixed is not None else round(max(0, min(5, rng.gauss(ability / 100 * 5, 0.8))), 1)
                    put(student_id, a, t, 0.0 if absent else m, absent=absent)

        for i in range(n_normal):
            fill(student("N%d" % i, section="ABC"[i % 3]), rng.gauss(65, 15))
        for i in range(3):
            student("NOMARKS%d" % i, group="no_marks")
        for i in range(3):
            fill(student("ABS%d" % i, group="all_absent"), 0, absent=True)
        first = {pub[0][0].assessment_id}
        for i in range(3):
            fill(student("ONE%d" % i, group="one_assessment"), 70, only=first)
        for i in range(2):
            fill(student("PERFECT%d" % i, group="perfect"), 100, fixed=5.0)
        for i in range(2):
            fill(student("ZERO%d" % i, group="zero"), 0, fixed=0.0)
        for i in range(2):
            fill(student("GONE%d" % i, status="withdrawn", group="withdrawn"), 60)
        fill(student("NOENROL", enrol=False, group="unenrolled"), 60)
        fill(student("LONG", name=("Aishwarya " * 30)[:200], group="long_name"), 55)
        fill(student("UNI", name="अनन्या सिंह 😀 O'Brien-Müller", group="unicode"), 72)
        for i in range(2):
            fill(student("NOSEC%d" % i, section=None, group="no_section"), 58)
        st = student("BADMAX", group="bad_max")                         # a part marked out of 0, and marks above the maximum
        put(st, pub[0][0], pub[0][1][0], 3.0, mx=0.0)
        put(st, pub[1][0], pub[1][1][0], 9.0, mx=5.0)
        fill(st, 50, only={pub[2][0].assessment_id, pub[3][0].assessment_id})
        st = student("WHOLE", group="whole_paper")                       # whole-paper score with no topic
        s.add(Score(school_id=sid, student_id=st, assessment_id=whole.assessment_id, topic_id=None, marks_obtained=14, max_marks=20))
        fill(st, 66)
        st = student("ONETOPIC", group="one_topic")                      # marks for a single topic only
        put(st, pub[0][0], m_tops[0], 4.0)
        put(st, pub[1][0], m_tops[0], 3.0)
        s8 = student("EIGHT", cls=cls8, section=None, group="class8_only")
        put(s8, small_a, small_tops[0], 4.0)
        # a second school whose data must never show up for the first one
        other = School(name="Other school", board="CBSE", academic_year_start=date(2026, 4, 1))
        s.add(other)
        s.flush()
        ocls = Class(school_id=other.school_id, grade=10, academic_year="2026-27")
        s.add(ocls)
        s.flush()
        osub = Subject(school_id=other.school_id, class_id=ocls.class_id, name="Mathematics", final_max_marks=100)
        s.add(osub)
        s.flush()
        ost = Student(school_id=other.school_id, erp_student_ref="OTHER-1", name=SECRET, admission_no="ZZ/1")
        s.add(ost)
        s.flush()
        s.add(Enrolment(school_id=other.school_id, student_id=ost.student_id, class_id=ocls.class_id, section="A", academic_year="2026-27", status="active"))
        ids["other_school"], ids["other_student"] = other.school_id, ost.student_id
        # marks typed into the draft grid (one filled, one blank, one absent): these must never count
        s.add_all([MarkDraft(school_id=sid, assessment_id=draft.assessment_id, student_id=ids["groups"]["normal"][0], topic_id=m_tops[0], marks=5.0),
                   MarkDraft(school_id=sid, assessment_id=draft.assessment_id, student_id=ids["groups"]["normal"][1], topic_id=m_tops[0], marks=None),
                   MarkDraft(school_id=sid, assessment_id=draft.assessment_id, student_id=ids["groups"]["normal"][2], topic_id=m_tops[0], marks=0.0, absent=True)])
    return ids


def _bad_numbers(obj, path=""):
    if isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
        yield path
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from _bad_numbers(v, "%s.%s" % (path, k))
    elif isinstance(obj, list):
        for i, v in enumerate(obj[:50]):
            yield from _bad_numbers(v, "%s[%d]" % (path, i))


def sweep(ids: dict) -> list:
    import json
    import os
    os.environ["AUTH_ALLOW_HEADER_STUB"] = "1"
    from fastapi.testclient import TestClient
    from app.main import app

    c = TestClient(app, raise_server_exceptions=False)
    spec = app.openapi()
    sid = ids["school"]
    params = {"student_id": ids["groups"]["normal"][0], "class_id": ids["class10"], "subject_id": ids["maths"], "assessment_id": ids["draft"], "school_id": sid}
    stu_variants = [(label, v) for label, vs in ids["groups"].items() for v in vs[:1]]
    class_variants = [("class10", ids["class10"]), ("class9_empty", ids["class9"]), ("class8_one", ids["class8"])]
    subject_variants = [("maths", ids["maths"]), ("science", ids["science"]), ("english", ids["english"]), ("empty_subject", ids["empty_subject"])]
    problems, calls = [], 0
    from app.services import reports as reports_svc
    report_ids = [i for i, _n, _d in reports_svc.CATALOGUE]

    def hit(role, path_tpl, extra_label, values, query=None):
        nonlocal calls
        url = path_tpl
        for k, v in values.items():
            url = url.replace("{%s}" % k, str(v))
        if "{" in url:
            return
        headers = {"X-School-Id": str(sid), "X-Role": role}
        if role in ("student", "parent"):
            headers["X-Student-Id"] = str(values.get("student_id", params["student_id"]))
        r = c.get(url, headers=headers, params=query or {})
        calls += 1
        label = "%s %s [%s] as %s" % ("GET", url, extra_label, role)
        if SECRET in r.text:
            problems.append("LEAK: %s returned another school's student" % label)
        if r.status_code >= 500:
            problems.append("%s -> %d %s" % (label, r.status_code, r.text[:160]))
            return
        try:
            body = r.json()
        except json.JSONDecodeError:
            return
        for bad in _bad_numbers(body):
            problems.append("%s -> NaN/inf at %s" % (label, bad))

    for role in ("admin", "teacher"):       # the other school's student, asked for by id from inside the first school: must be "not found"
        for path in ("/students/%d/bundle", "/api/v1/people/students/%d/export", "/students/%d/predictions", "/api/v1/students/%d/replay"):
            r = c.get(path % ids["other_student"], headers={"X-School-Id": str(sid), "X-Role": role})
            calls += 1
            if r.status_code == 200 or SECRET in r.text:
                problems.append("LEAK: GET %s as %s in school %d -> %d" % (path % ids["other_student"], role, sid, r.status_code))
    for path, ops in spec["paths"].items():
        if "get" not in ops:
            continue
        names = [p["name"] for p in ops["get"].get("parameters", []) if p["in"] == "path"]
        if "report_id" in names:       # every report x every class x every section filter, as staff
            for rid in report_ids:
                for label, cv in class_variants:
                    for sec in (None, "A", "B", "Z"):
                        for role in ("admin", "teacher"):
                            hit(role, path, "%s/%s/section=%s" % (rid, label, sec), dict(params, class_id=cv, report_id=rid), {"section": sec} if sec else None)
            continue
        unknown = [n for n in names if n not in params]
        if unknown:
            print("note: %s needs %s (a real job id or token); not swept" % (path, unknown))
            continue
        if "/platform" in path or "/auth/" in path:
            continue
        for role in ("admin", "teacher", "student", "parent"):
            if "student_id" in names:
                for label, sv in stu_variants:
                    hit(role, path, label, dict(params, student_id=sv))
            elif "class_id" in names:
                for label, cv in class_variants:
                    hit(role, path, label, dict(params, class_id=cv))
            elif "subject_id" in names:
                for label, sv in subject_variants:
                    hit(role, path, label, dict(params, subject_id=sv))
            else:
                hit(role, path, "-", params)
    print("sweep: %d calls over %d GET endpoints" % (calls, sum(1 for o in spec["paths"].values() if "get" in o)))
    return problems


def sweep_writes(ids: dict) -> list:
    """Every POST/PUT/PATCH/DELETE endpoint with an empty, a junk and a wrong-typed body: a client mistake must be a 4xx, never a 5xx."""
    import os
    os.environ["AUTH_ALLOW_HEADER_STUB"] = "1"
    from fastapi.testclient import TestClient
    from app.main import app

    c = TestClient(app, raise_server_exceptions=True)      # a server error raises here, so the cause is reported rather than just "500"
    sid = ids["school"]
    fill = {"student_id": ids["groups"]["normal"][1], "class_id": ids["class10"], "subject_id": ids["maths"], "assessment_id": ids["draft"], "school_id": sid}
    problems, calls = [], 0
    long = "x" * 5000       # PostgreSQL enforces column lengths (SQLite does not): over-long text must be a 4xx, not a database error
    bodies = [{k: long for k in ("name", "title", "message", "reason", "email", "admission_no", "section", "note", "description", "relationship", "topic", "kind")},
              {}, {"name": None, "id": "x", "marks": "abc", "items": 5}, [], "text"]
    for path, ops in app.openapi()["paths"].items():
        if "/platform" in path or "/auth/" in path or path in ("/health", "/api/v1/health"):
            continue
        for method in ("post", "put", "patch", "delete"):
            if method not in ops:
                continue
            url = path
            for k, v in fill.items():
                url = url.replace("{%s}" % k, str(v))
            url = url.replace("{report_id}", "attendance")
            import re
            url = re.sub(r"\{[^}]+\}", "999999", url)
            for role in ("admin", "teacher"):
                for body in bodies:
                    try:
                        r = c.request(method.upper(), url, json=body, headers={"X-School-Id": str(sid), "X-Role": role})
                    except Exception as e:  # noqa: BLE001
                        import traceback
                        calls += 1
                        problems.append("%s %s as %s body=%r -> %s: %s | %s" % (method.upper(), url, role, body, type(e).__name__, str(e)[:100],
                                                                                 traceback.format_exc().splitlines()[-4].strip()))
                        continue
                    calls += 1
                    if SECRET in r.text:
                        problems.append("LEAK: %s %s as %s returned another school's student" % (method.upper(), url, role))
                    if r.status_code >= 500:
                        problems.append("%s %s as %s body=%r -> %d %s" % (method.upper(), url, role, body, r.status_code, r.text[:120]))
    print("write sweep: %d calls" % calls)
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--normal", type=int, default=40)
    a = ap.parse_args()
    init_db(get_engine())
    ids = build(a.normal)
    n = sum(len(v) for v in ids["groups"].values())
    print("built messy school %d: %d students in %d groups" % (ids["school"], n, len(ids["groups"])))
    with session_scope(school_id=ids["school"]) as s:
        rep = run_school(s, ids["school"])
    print("recomputed %d students, %d errors" % (rep.students, len(rep.errors)))
    problems = ["recompute: " + e for e in rep.errors]
    if get_engine().dialect.name == "postgresql":       # a PostgreSQL run only means something if row-level security is really on
        from sqlalchemy import func
        with session_scope(school_id=ids["other_school"]) as s:
            seen_by_other = s.scalar(select(func.count()).select_from(Score))
        with session_scope() as s:
            seen_unbound = s.scalar(select(func.count()).select_from(Score))
        print("row-level security: the other school sees %d of this school's score rows, an unbound session sees %d (both must be 0)" % (seen_by_other, seen_unbound))
        if seen_by_other or seen_unbound:
            problems.append("row-level security is NOT active (connect as an ordinary role after `alembic upgrade head`, not a superuser)")
    problems += sweep(ids)
    problems += sweep_writes(ids)
    seen = set()
    for p in problems:
        key = p.split(" -> ")[0].split(" [")[0] + p[p.find(" -> "):][:60]
        if key not in seen:
            seen.add(key)
            print("PROBLEM:", p)
    print("%d problem lines (%d distinct)" % (len(problems), len(seen)))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
