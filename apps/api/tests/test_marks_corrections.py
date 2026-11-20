"""Correcting marks after publishing, and a teacher adding and editing students in their own classes."""
import pytest
from sqlalchemy import select

from app.models import AuditLog, Score
from tests.test_marks_assessments import M, H, body, client_as, env  # noqa: F401
from tests.test_marks_publish import fill, publish
from tests.test_marks_sheet import cell, make, sheet, stu

pytestmark = pytest.mark.real_auth


def corr(client, aid, cells=(), absent=(), reason="Marked the wrong paper"):
    return client.post(M + "/assessments/%d/corrections" % aid, json=dict(reason=reason, cells=list(cells), absent=list(absent)), headers=H)


def published(env, who="admin"):
    admin = client_as("admin")
    aid = make(env)
    fill(env, admin, aid)
    assert publish(admin, aid).status_code == 200
    return aid, client_as(who)


def test_a_published_mark_can_be_corrected_with_a_reason_and_is_logged(env):
    aid, admin = published(env)
    r = corr(admin, aid, [cell(env, "Asha", 0, 11)])
    assert r.status_code == 200, r.text
    assert r.json()["changed"] == 1 and r.json()["job_id"]
    row = next(x for x in sheet(admin, aid)["students"] if x["name"] == "Asha")
    assert row["marks"][str(env.topics["Mathematics"][0])] == 11
    with env.Session() as s:
        log = s.scalar(select(AuditLog).where(AuditLog.action == "assessment.marks_corrected"))
        assert log.detail["reason"] == "Marked the wrong paper" and log.detail["changes"][0]["old"] == 7 and log.detail["changes"][0]["new"] == 11
        assert len(list(s.scalars(select(Score).where(Score.assessment_id == aid)))) == 6          # edited in place, no duplicate row


def test_corrections_need_a_reason_a_real_change_and_a_valid_mark(env):
    aid, admin = published(env)
    assert corr(admin, aid, [cell(env, "Asha", 0, 11)], reason=" ").status_code == 422
    assert corr(admin, aid, [cell(env, "Asha", 0, 7)]).status_code == 422                            # same value: nothing changed
    assert corr(admin, aid, [cell(env, "Asha", 0, 13)]).status_code == 422                           # more than the 12 available
    assert corr(admin, aid, [cell(env, "Asha", 0, None)]).status_code == 422                         # a published mark cannot be cleared
    assert next(x for x in sheet(admin, aid)["students"] if x["name"] == "Asha")["marks"][str(env.topics["Mathematics"][0])] == 7


def test_a_student_can_be_marked_absent_and_back(env):
    aid, admin = published(env)
    sid = stu(env, "Asha")
    assert corr(admin, aid, absent=[dict(student_id=sid, absent=True)]).status_code == 200
    assert next(x for x in sheet(admin, aid)["students"] if x["name"] == "Asha")["absent"] is True
    assert corr(admin, aid, absent=[dict(student_id=sid, absent=False)]).status_code == 422          # back to present needs every mark
    assert corr(admin, aid, [cell(env, "Asha", 0, 9), cell(env, "Asha", 1, 6)], absent=[dict(student_id=sid, absent=False)]).status_code == 200
    assert next(x for x in sheet(admin, aid)["students"] if x["name"] == "Asha")["absent"] is False


def test_drafts_and_other_teachers_cannot_use_corrections(env):
    admin = client_as("admin")
    draft = make(env)
    assert corr(admin, draft, [cell(env, "Asha", 0, 5)]).status_code == 409
    aid, _ = published(env)
    assert client_as("rao").get(M + "/assessments/%d/sheet" % aid).json()["correctable"] is True       # rao teaches Maths in every section
    assert corr(client_as("rao"), aid, [cell(env, "Asha", 0, 10)]).status_code == 200
    assert corr(client_as("sen"), aid, [cell(env, "Asha", 0, 8)]).status_code in (403, 404)           # sen teaches only section A of every subject: not every section
    assert corr(client_as("idle"), aid, [cell(env, "Asha", 0, 8)]).status_code in (403, 404)
    assert corr(client_as("ladmin"), aid, [cell(env, "Asha", 0, 8)]).status_code == 404                # another school


def test_a_teacher_adds_and_edits_students_only_where_they_teach(env):
    P = "/api/v1/people"
    sen = client_as("sen")                                                                               # section A only
    ok = sen.post(P + "/students", json=dict(class_id=env.cls, admission_no="N1", name="Nila", section="A", roll_no="9"), headers=H)
    assert ok.status_code == 201, ok.text
    assert sen.post(P + "/students", json=dict(class_id=env.cls, admission_no="N2", name="Omar", section="B"), headers=H).status_code == 403   # a section they do not teach
    assert sen.post(P + "/students", json=dict(class_id=env.cls, admission_no="N3", name="Pia", section="A", roll_no="9"), headers=H).status_code == 409   # roll taken
    sid = ok.json()["student_id"]
    assert sen.patch(P + "/students/%d" % sid, json=dict(name="Nila K", roll_no="10"), headers=H).status_code == 200
    mine = sen.get(P + "/students?class_id=%d&q=Nila" % env.cls).json()["items"]
    assert [(x["name"], x["roll_no"]) for x in mine] == [("Nila K", "10")]
    assert sen.patch(P + "/students/%d" % stu(env, "Bela"), json=dict(name="X"), headers=H).status_code == 403          # Bela is in section B
    assert client_as("idle").post(P + "/students", json=dict(class_id=env.cls, admission_no="N4", name="Q", section="A"), headers=H).status_code == 403
    assert sen.delete(P + "/students/%d" % sid, headers=H).status_code == 403                             # deleting stays with the administrator
    with env.Session() as s:
        assert {r.action for r in s.scalars(select(AuditLog).where(AuditLog.action.like("student.%")))} == {"student.added", "student.edited"}
