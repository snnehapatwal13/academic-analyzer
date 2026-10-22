"""M4 step 2: the marks grid (draft marks, absent, validation, scope)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import security as sec
from app.main import app
from app.models import Assessment, MarkDraft, Membership, Score, User
from tests.test_marks_assessments import M, H, PW, body, client_as, env  # noqa: F401  (the fixture is shared)

pytestmark = pytest.mark.real_auth


def make(env, who="admin", subject="Mathematics", **over):
    r = client_as(who).post(M + "/assessments", json=body(env, subject, **over), headers=H)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def sheet(client, aid):
    r = client.get(M + "/assessments/%d/sheet" % aid)
    assert r.status_code == 200, r.text
    return r.json()


def stu(env, name):
    with env.Session() as s:
        from app.models import Student
        return s.scalar(select(Student.student_id).where(Student.name == name))


def put(client, aid, cells=(), absent=()):
    return client.put(M + "/assessments/%d/sheet" % aid, json=dict(cells=list(cells), absent=list(absent)), headers=H)


def cell(env, name, topic_index, marks):
    return dict(student_id=stu(env, name), topic_id=env.topics["Mathematics"][topic_index], marks=marks)


def test_empty_sheet_lists_topics_students_and_a_summary(env):
    admin = client_as("admin")
    aid = make(env)
    sh = sheet(admin, aid)
    assert [(t["name"], t["max_marks"]) for t in sh["topics"]] == [("Polynomials", 12), ("Quadratic Equations", 8)]
    assert [(r["name"], r["section"]) for r in sh["students"]] == [("Asha", "A"), ("Chitra", "A"), ("Bela", "B")]        # by section, then name
    assert all(r["absent"] is False and set(r["marks"].values()) == {None} for r in sh["students"])
    assert sh["summary"] == dict(students=3, absent=0, cells=6, entered=0, complete=False) and sh["locked"] is False
    only_b = sheet(admin, make(env, sections=["B"]))
    assert [r["name"] for r in only_b["students"]] == ["Bela"]


def test_marks_are_saved_overwritten_cleared_and_rounded(env):
    admin = client_as("admin")
    aid = make(env)
    t0, t1 = env.topics["Mathematics"][:2]
    assert put(admin, aid, [cell(env, "Asha", 0, 10), cell(env, "Asha", 1, 7.555)]).json()["saved"] == 2
    row = next(r for r in sheet(admin, aid)["students"] if r["name"] == "Asha")
    assert row["marks"] == {str(t0): 10, str(t1): 7.56}                                                                  # two decimals
    put(admin, aid, [cell(env, "Asha", 0, 11)])
    assert next(r for r in sheet(admin, aid)["students"] if r["name"] == "Asha")["marks"][str(t0)] == 11               # overwritten, no duplicate row
    put(admin, aid, [cell(env, "Asha", 0, None)])
    assert next(r for r in sheet(admin, aid)["students"] if r["name"] == "Asha")["marks"][str(t0)] is None            # cleared
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(MarkDraft).where(MarkDraft.assessment_id == aid)) == 2
        assert s.scalar(select(func.count()).select_from(Score)) == 0                                                  # drafts never become scores
        d = s.scalar(select(MarkDraft).where(MarkDraft.topic_id == t1))
        assert d.updated_by == "Admin" and d.updated_at is not None


def test_validation_refuses_and_saves_nothing(env):
    admin = client_as("admin")
    aid = make(env)
    r = put(admin, aid, [cell(env, "Asha", 0, 12.5)])
    assert r.status_code == 422 and "Asha scored more than the 12 marks available" in r.json()["detail"]
    assert put(admin, aid, [cell(env, "Asha", 1, 8.01)]).status_code == 422
    assert put(admin, aid, [cell(env, "Asha", 0, -1)]).status_code == 422
    assert put(admin, aid, [cell(env, "Asha", 0, 12), cell(env, "Asha", 1, 8)]).status_code == 200                      # the maximum itself is fine
    r = put(admin, aid, [cell(env, "Bela", 0, 5), cell(env, "Chitra", 0, 99), cell(env, "Chitra", 1, 99)])
    assert r.status_code == 422 and "and 1 more problem" in r.json()["detail"]
    assert next(r for r in sheet(admin, aid)["students"] if r["name"] == "Bela")["marks"][str(env.topics["Mathematics"][0])] is None   # atomic: Bela's valid 5 was not saved
    other_topic = dict(student_id=stu(env, "Asha"), topic_id=env.topics["Mathematics"][5], marks=1)
    r = put(admin, aid, [other_topic])
    assert r.status_code == 422 and "not tagged" in r.json()["detail"]
    assert put(admin, aid, [dict(student_id=999999, topic_id=env.topics["Mathematics"][0], marks=1)]).status_code == 422
    assert admin.put(M + "/assessments/%d/sheet" % aid, json=dict(cells=[dict(student_id=1, topic_id=1, marks="abc")]), headers=H).status_code == 422


def test_absent_clears_marks_and_blocks_entry_until_unticked(env):
    admin = client_as("admin")
    aid = make(env)
    asha = stu(env, "Asha")
    put(admin, aid, [cell(env, "Asha", 0, 9), cell(env, "Bela", 0, 4)])
    assert put(admin, aid, absent=[dict(student_id=asha, absent=True)]).status_code == 200
    row = next(r for r in sheet(admin, aid)["students"] if r["name"] == "Asha")
    assert row["absent"] is True and set(row["marks"].values()) == {None}                                               # her 9 was cleared
    r = put(admin, aid, [cell(env, "Asha", 0, 5)])
    assert r.status_code == 422 and "marked absent" in r.json()["detail"]
    assert put(admin, aid, [cell(env, "Asha", 0, 5)], [dict(student_id=asha, absent=False)]).status_code == 200        # un-tick and enter in one save
    row = next(r for r in sheet(admin, aid)["students"] if r["name"] == "Asha")
    assert row["absent"] is False and row["marks"][str(env.topics["Mathematics"][0])] == 5
    assert put(admin, aid, [cell(env, "Asha", 1, 3)], [dict(student_id=asha, absent=True)]).status_code == 422       # absent and marks together make no sense
    assert put(admin, aid, [cell(env, "Asha", 0, None)], [dict(student_id=asha, absent=True)]).status_code == 200      # clearing while absent is fine


def test_summary_and_complete_flag(env):
    admin = client_as("admin")
    aid = make(env)
    full = [cell(env, n, i, m) for n in ("Asha", "Chitra") for i, m in ((0, 6), (1, 4))]
    assert put(admin, aid, full).json()["summary"] == dict(students=3, absent=0, cells=6, entered=4, complete=False)
    r = put(admin, aid, absent=[dict(student_id=stu(env, "Bela"), absent=True)]).json()
    assert r["summary"] == dict(students=3, absent=1, cells=4, entered=4, complete=True)                                # an absent student needs no marks
    assert sheet(admin, aid)["summary"]["complete"] is True


def test_a_teacher_enters_marks_only_for_their_sections(env):
    sen, rao, idle = client_as("sen"), client_as("rao"), client_as("idle")
    aid = make(env, "admin")                                                                                            # whole-class Mathematics, made by the admin
    sh = sheet(sen, aid)
    assert [r["name"] for r in sh["students"]] == ["Asha", "Chitra"]                                                    # sen teaches section A only
    assert put(sen, aid, [cell(env, "Asha", 0, 10)]).status_code == 200
    r = put(sen, aid, [cell(env, "Bela", 0, 10)])
    assert r.status_code == 422 and "not on this sheet, or not in your sections" in r.json()["detail"]
    assert put(sen, aid, absent=[dict(student_id=stu(env, "Bela"), absent=True)]).status_code == 422
    assert [r["name"] for r in sheet(rao, aid)["students"]] == ["Asha", "Chitra", "Bela"]                                # rao: Mathematics, every section
    assert put(rao, aid, [cell(env, "Bela", 0, 3)]).status_code == 200
    assert next(r for r in sheet(rao, aid)["students"] if r["name"] == "Asha")["marks"][str(env.topics["Mathematics"][0])] == 10   # shared sheet, both see it
    assert idle.get(M + "/assessments/%d/sheet" % aid).status_code == 403
    assert put(idle, aid, [cell(env, "Asha", 0, 1)]).status_code == 403
    sci = make(env, "admin", "Science")
    assert rao.get(M + "/assessments/%d/sheet" % sci).status_code == 403                                                # rao does not teach Science


def test_locked_sheets_refuse_marks(env):
    admin = client_as("admin")
    aid = make(env)
    put(admin, aid, [cell(env, "Asha", 0, 5)])
    with env.Session() as s:
        s.get(Assessment, aid).status = "published"
        s.commit()
    r = put(admin, aid, [cell(env, "Asha", 0, 6)])
    assert r.status_code == 409 and "locked" in r.json()["detail"]
    assert sheet(admin, aid)["locked"] is True
    erp = make(env)
    with env.Session() as s:
        s.get(Assessment, erp).erp_exam_ref = "EX9"
        s.commit()
    assert put(admin, erp, [cell(env, "Asha", 0, 1)]).status_code == 409


def test_changing_a_drafts_topics_clears_the_affected_marks(env):
    admin = client_as("admin")
    aid = make(env)
    t = env.topics["Mathematics"]
    put(admin, aid, [cell(env, "Asha", 0, 12), cell(env, "Asha", 1, 8), cell(env, "Bela", 1, 2)])
    # keep topic 0 but lower it to 10 (Asha's 12 no longer fits); drop topic 1 (2 marks entered); add topic 2
    r = admin.patch(M + "/assessments/%d" % aid, json=dict(max_marks=20, topics=[dict(topic_id=t[0], marks=10), dict(topic_id=t[2], marks=10)]), headers=H).json()
    assert r["cleared_marks"] == 3                                                                                      # Asha t0 (too big), Asha t1 and Bela t1 (removed)
    sh = sheet(admin, aid)
    assert [x["topic_id"] for x in sh["topics"]] == [t[0], t[2]]
    assert next(x for x in sh["students"] if x["name"] == "Asha")["marks"] == {str(t[0]): None, str(t[2]): None}
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(MarkDraft).where(MarkDraft.topic_id == t[1])) == 0
    put(admin, aid, [cell(env, "Asha", 0, 10)])
    r = admin.patch(M + "/assessments/%d" % aid, json=dict(title="same topics"), headers=H).json()
    assert r["cleared_marks"] == 0 and next(x for x in sheet(admin, aid)["students"] if x["name"] == "Asha")["marks"][str(t[0])] == 10


def test_deleting_a_draft_removes_its_marks(env):
    admin = client_as("admin")
    aid = make(env)
    put(admin, aid, [cell(env, "Asha", 0, 5)], [dict(student_id=stu(env, "Bela"), absent=True)])
    assert admin.delete(M + "/assessments/%d" % aid, headers=H).status_code == 200
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(MarkDraft)) == 0
    assert admin.get(M + "/assessments/%d/sheet" % aid).status_code == 404


def test_access_control(env):
    admin = client_as("admin")
    aid = make(env)
    assert TestClient(app).get(M + "/assessments/%d/sheet" % aid).status_code == 401
    with env.Session() as s:
        u = User(email="parent@g.test", name="Parent", password_hash=sec.hash_password(PW))
        s.add(u)
        s.flush()
        s.add(Membership(school_id=1, user_id=u.user_id, role="parent"))
        s.commit()
    parent = TestClient(app)
    assert parent.post("/api/v1/auth/login", json=dict(email="parent@g.test", password=PW)).status_code == 200
    assert parent.get(M + "/assessments/%d/sheet" % aid).status_code == 403
    assert put(parent, aid, [cell(env, "Asha", 0, 1)]).status_code == 403
    assert client_as("ladmin").get(M + "/assessments/%d/sheet" % aid).status_code == 404
    assert admin.get(M + "/assessments/999999/sheet").status_code == 404
