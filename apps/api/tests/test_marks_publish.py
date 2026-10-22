"""M4 step 3: publishing a marks sheet (lock, write scores, recompute)."""
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import security as sec
from app.main import app
from app.models import Assessment, AuditLog, Enrolment, MarkDraft, Membership, PerformanceRecord, Score, Section, Student, User
from app.services.jobs import get_runner
from tests.test_marks_assessments import M, H, PW, body, client_as, env  # noqa: F401
from tests.test_marks_sheet import cell, make, put, sheet, stu

pytestmark = pytest.mark.real_auth


def fill(env, client, aid, names=("Asha", "Bela", "Chitra"), marks=(7, 5)):
    cells = [cell(env, n, i, m) for n in names for i, m in enumerate(marks)]
    assert put(client, aid, cells).status_code == 200


def publish(client, aid):
    return client.post(M + "/assessments/%d/publish" % aid, headers=H)


def test_publish_writes_scores_locks_the_sheet_and_queues_a_recompute(env):
    admin = client_as("admin")
    aid = make(env)
    fill(env, admin, aid, ("Asha", "Chitra"))
    put(admin, aid, absent=[dict(student_id=stu(env, "Bela"), absent=True)])
    r = publish(admin, aid)
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["students"], out["absent"], out["scores"]) == (3, 1, 6) and out["job_id"] and out["published_at"]
    t0, t1 = env.topics["Mathematics"][:2]
    with env.Session() as s:
        a = s.get(Assessment, aid)
        assert (a.status, a.published_by) == ("published", "Admin") and a.published_at is not None
        rows = {(sc.student_id, sc.topic_id): sc for sc in s.scalars(select(Score).where(Score.assessment_id == aid))}
        assert len(rows) == 6 and all(sc.question_id is None for sc in rows.values())
        asha = rows[(stu(env, "Asha"), t0)]
        assert (asha.marks_obtained, asha.max_marks, asha.absent_flag) == (7, 12, False)                      # max is the TOPIC's maximum
        assert rows[(stu(env, "Asha"), t1)].max_marks == 8
        bela = rows[(stu(env, "Bela"), t0)]
        assert (bela.marks_obtained, bela.max_marks, bela.absent_flag) == (0.0, 12, True)                     # absent = 0 + flag, like the ERP sync
        log = s.scalar(select(AuditLog).where(AuditLog.action == "assessment.published"))
        assert log.school_id == 1 and log.detail["assessment_id"] == aid and log.detail["scores"] == 6
    assert get_runner().status(out["job_id"], 1)["status"] == "done"
    listed = admin.get(M + "/assessments/%d" % aid).json()
    assert listed["status"] == "published" and listed["editable"] is False and listed["published_at"]


def test_the_published_sheet_is_locked_and_read_from_the_scores(env):
    admin = client_as("admin")
    aid = make(env)
    fill(env, admin, aid)
    publish(admin, aid)
    sh = sheet(admin, aid)
    assert sh["locked"] is True and sh["summary"]["complete"] is True
    asha = next(r for r in sh["students"] if r["name"] == "Asha")
    assert asha["marks"] == {str(env.topics["Mathematics"][0]): 7.0, str(env.topics["Mathematics"][1]): 5.0}
    assert put(admin, aid, [cell(env, "Asha", 0, 1)]).status_code == 409
    assert admin.patch(M + "/assessments/%d" % aid, json=dict(title="x"), headers=H).status_code == 409
    assert admin.delete(M + "/assessments/%d" % aid, headers=H).status_code == 409
    again = publish(admin, aid)
    assert again.status_code == 409 and "already published" in again.json()["detail"]
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(Score).where(Score.assessment_id == aid)) == 6        # no double write


def test_missing_marks_block_publishing_and_name_the_students(env):
    admin = client_as("admin")
    aid = make(env)
    put(admin, aid, [cell(env, "Asha", 0, 7), cell(env, "Asha", 1, 5), cell(env, "Bela", 0, 4)])             # Bela: 1 missing; Chitra: 2 missing
    r = publish(admin, aid)
    assert r.status_code == 409
    d = r.json()["detail"]
    assert "Marks are missing for 2 students" in d and "Bela (1)" in d and "Chitra (2)" in d and "mark the student absent" in d
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(Score)) == 0                                        # nothing written
        assert s.get(Assessment, aid).status == "draft"
    put(admin, aid, [cell(env, "Bela", 1, 3)], [dict(student_id=stu(env, "Chitra"), absent=True)])
    assert publish(admin, aid).status_code == 200


def test_a_long_list_of_missing_students_is_summarised(env):
    admin = client_as("admin")
    with env.Session() as s:
        for i in range(8):
            st = Student(school_id=1, erp_student_ref="x%d" % i, name="Kid%d" % i, admission_no="K%d" % i)
            s.add(st)
            s.flush()
            s.add(Enrolment(school_id=1, student_id=st.student_id, class_id=env.cls, section="A", academic_year="2026-27"))
        s.commit()
    r = publish(admin, make(env))
    assert "Marks are missing for 11 students" in r.json()["detail"] and "and 6 more" in r.json()["detail"]


def test_edge_cases(env):
    admin = client_as("admin")
    with env.Session() as s:
        s.add(Section(school_id=1, class_id=env.cls, name="C"))
        s.commit()
    empty = make(env, sections=["C"])                                                                         # a section with no students
    r = publish(admin, empty)
    assert r.status_code == 409 and "no students" in r.json()["detail"]
    aid = make(env)
    with env.Session() as s:
        s.add(Score(school_id=1, student_id=stu(env, "Asha"), assessment_id=aid, topic_id=env.topics["Mathematics"][0], marks_obtained=1, max_marks=12))
        s.commit()
    assert publish(admin, aid).status_code == 409                                                             # stray scores: refuse rather than guess
    erp = make(env)
    with env.Session() as s:
        s.get(Assessment, erp).erp_exam_ref = "EX1"
        s.commit()
    assert "ERP" in publish(admin, erp).json()["detail"]
    assert publish(admin, 999999).status_code == 404


def test_withdrawn_students_do_not_block_or_get_scores(env):
    admin = client_as("admin")
    aid = make(env)
    fill(env, admin, aid)
    with env.Session() as s:
        s.scalar(select(Enrolment).where(Enrolment.student_id == stu(env, "Bela"))).status = "withdrawn"
        s.commit()
    r = publish(admin, aid).json()
    assert (r["students"], r["scores"]) == (2, 4)
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(Score).where(Score.student_id == stu(env, "Bela"))) == 0


def test_who_may_publish(env):
    sen, rao, idle, miss = client_as("sen"), client_as("rao"), client_as("idle"), client_as("miss")
    whole = make(env, "admin")                                                                                # whole-class Mathematics
    fill(env, rao, whole)
    r = publish(sen, whole)                                                                                   # sen teaches section A only
    assert r.status_code == 403 and "every section" in r.json()["detail"]
    assert publish(idle, whole).status_code == 403
    assert publish(miss, whole).status_code == 403
    assert publish(rao, whole).status_code == 200                                                             # Mathematics, every section
    part = make(env, "admin", sections=["A"])
    fill(env, sen, part, ("Asha", "Chitra"))
    assert publish(sen, part).status_code == 200                                                              # section A only is fine for sen
    parent_ok = TestClient(app)
    with env.Session() as s:
        u = User(email="p@g.test", name="P", password_hash=sec.hash_password(PW))
        s.add(u)
        s.flush()
        s.add(Membership(school_id=1, user_id=u.user_id, role="parent"))
        s.commit()
    assert parent_ok.post("/api/v1/auth/login", json=dict(email="p@g.test", password=PW)).status_code == 200
    other = make(env, "admin")
    assert publish(parent_ok, other).status_code == 403
    assert publish(TestClient(app), other).status_code == 401
    assert publish(client_as("ladmin"), other).status_code == 404


def test_published_marks_reach_the_analytics(env):
    admin = client_as("admin")
    aid = make(env)
    fill(env, admin, aid, marks=(6, 4))
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(PerformanceRecord)) == 0                              # a draft changes nothing
    out = publish(admin, aid).json()
    assert get_runner().status(out["job_id"], 1)["status"] == "done"
    with env.Session() as s:
        recs = s.scalars(select(PerformanceRecord).where(PerformanceRecord.level == "topic", PerformanceRecord.student_id == stu(env, "Asha"))).all()
        by_topic = {r.level_ref: r for r in recs}
        t0, t1 = env.topics["Mathematics"][:2]
        assert round(by_topic[t0].pct, 1) == 50.0 and round(by_topic[t1].pct, 1) == 50.0                       # 6/12 and 4/8
        assert by_topic[t0].inputs == [aid]                                                                    # and it names the assessment behind the number


def test_an_erp_assessment_can_be_viewed_in_the_grid(env):
    admin = client_as("admin")
    t0 = env.topics["Mathematics"][0]
    asha, bela = stu(env, "Asha"), stu(env, "Bela")          # looked up first: a second session inside the block would roll back the first (one shared test connection)
    with env.Session() as s:
        a = Assessment(school_id=1, class_id=env.cls, subject_id=env.subj["Mathematics"], type_id=env.types["PT1"], title="From ERP", date=date(2026, 6, 1),
                       max_marks=10, erp_exam_ref="EX1", status="published")
        s.add(a)
        s.flush()
        s.add(Score(school_id=1, student_id=asha, assessment_id=a.assessment_id, topic_id=t0, marks_obtained=8, max_marks=10))
        s.add(Score(school_id=1, student_id=bela, assessment_id=a.assessment_id, topic_id=t0, marks_obtained=0, max_marks=10, absent_flag=True))
        s.commit()
        erp = a.assessment_id
    sh = sheet(admin, erp)
    assert sh["locked"] is True and [(t["topic_id"], t["max_marks"]) for t in sh["topics"]] == [(t0, 10)]
    rows = {r["name"]: r for r in sh["students"]}
    assert rows["Asha"]["marks"][str(t0)] == 8 and rows["Bela"]["absent"] is True and rows["Chitra"]["marks"][str(t0)] is None
