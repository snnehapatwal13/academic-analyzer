"""M4 step 4: CSV import of marks into a draft assessment."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.main import app
from app.models import Assessment, MarkDraft, Score
from tests.test_marks_assessments import M, H, body, client_as, env  # noqa: F401
from tests.test_marks_sheet import cell, make, put, sheet, stu

pytestmark = pytest.mark.real_auth

# Mathematics topics in the fixture are "Polynomials" (max 12) and "Quadratic Equations" (max 8).


def preview(client, aid, text):
    return client.post(M + "/assessments/%d/import/preview" % aid, json=dict(csv=text), headers=H)


def commit(client, aid, text):
    return client.post(M + "/assessments/%d/import/commit" % aid, json=dict(csv=text), headers=H)


def marks_of(client, aid, name):
    row = next(r for r in sheet(client, aid)["students"] if r["name"] == name)
    t0, t1 = [str(t["topic_id"]) for t in sheet(client, aid)["topics"]]
    return row["marks"][t0], row["marks"][t1], row["absent"]


def test_template_lists_the_students_topics_and_current_marks(env):
    admin = client_as("admin")
    aid = make(env)
    put(admin, aid, [cell(env, "Asha", 0, 9)], [dict(student_id=stu(env, "Bela"), absent=True)])
    r = admin.get(M + "/assessments/%d/import/template" % aid)
    assert r.status_code == 200 and "marks-template.csv" in r.headers["content-disposition"]
    lines = r.text.strip().splitlines()
    assert lines[0] == "admission_no,name,Polynomials,Quadratic Equations,absent"
    assert lines[1].startswith("A0,Asha,9.0,,") and lines[3].endswith(",,,yes")                                       # prefilled, absent shown
    assert len(lines) == 4


def test_preview_reports_each_row_and_saves_nothing(env):
    admin = client_as("admin")
    aid = make(env)
    text = ("admission_no,name,Polynomials,Quadratic Equations,absent\n"
            "A0,Asha,10,6,\n"                    # ok
            "A1,Bela,13,2,\n"                    # 13 > 12
            "A2,Chitra,abc,2,\n"                 # not a number
            "A9,Nobody,5,5,\n"                   # no such student
            "A0,Asha again,1,1,\n"               # repeats line 2
            "A1,Bela,-1,,\n"                     # negative
            ",,,,\n"                             # blank line ignored
            "A2,Chitra,,,maybe\n")               # bad absent value
    r = preview(admin, aid, text)
    assert r.status_code == 200
    out = r.json()
    assert out["counts"] == dict(update=1, unchanged=0, error=6) and out["committed"] is False and out["cells_changed"] == 2
    by = {x["line"]: x for x in out["rows"]}
    assert by[2]["status"] == "update" and by[2]["changes"] == 2 and by[2]["name"] == "Asha"
    assert "Polynomials: 13 is more than the 12 marks available" in by[3]["errors"][0]
    assert "'abc' is not a number" in by[4]["errors"][0]
    assert "No student with admission number A9 is on this sheet" in by[5]["errors"][0]
    assert "already on line 2" in by[6]["errors"][0]
    assert "already on line 3" in by[7]["errors"][0] and any("cannot be negative" in e for e in by[7]["errors"])    # a row can have several problems; all are listed
    assert any("Absent must be yes or no, not 'maybe'" in e for e in by[9]["errors"])
    assert [c["name"] for c in out["columns"]["matched"]] == ["Polynomials", "Quadratic Equations"] and out["columns"]["ignored"] == []
    assert out["not_in_file"] == 0
    assert sheet(admin, aid)["summary"]["entered"] == 0                                                             # the preview saved nothing


def test_commit_keeps_the_good_rows_and_skips_the_bad_ones(env):
    admin = client_as("admin")
    aid = make(env)
    text = "admission_no,Polynomials,Quadratic Equations\nA0,10,6\nA1,99,2\nA2,4,8\n"                                # Bela's row is bad
    out = commit(admin, aid, text).json()
    assert out["committed"] and out["counts"] == dict(update=2, unchanged=0, error=1)
    assert marks_of(admin, aid, "Asha") == (10, 6, False) and marks_of(admin, aid, "Chitra") == (4, 8, False)
    assert marks_of(admin, aid, "Bela") == (None, None, False)                                                      # nothing from the rejected row, not even the valid 2
    again = commit(admin, aid, text).json()
    assert again["counts"] == dict(update=0, unchanged=2, error=1) and again["cells_changed"] == 0                  # importing the same file twice changes nothing
    with env.Session() as s:
        assert s.scalar(select(func.count()).select_from(Score)) == 0                                               # drafts only: nothing is published


def test_blank_cells_leave_marks_alone_and_unknown_columns_are_listed(env):
    admin = client_as("admin")
    aid = make(env)
    put(admin, aid, [cell(env, "Asha", 0, 9), cell(env, "Asha", 1, 7)])
    text = "Admission No,Student,polynomials,Notes,Quadratic Equations,Extra\nA0,Asha,,keep,5,x\n"                 # no Polynomials value; headers vary in case
    out = commit(admin, aid, text).json()
    assert out["counts"]["update"] == 1 and out["columns"]["ignored"] == ["Notes", "Extra"]                         # 'Student' is a known informational column
    assert marks_of(admin, aid, "Asha") == (9, 5, False)                                                            # Polynomials untouched, Quadratic changed
    only_one = commit(admin, aid, "admission_no,Polynomials\nA2,3\n").json()
    assert only_one["columns"]["topics_without_a_column"] == ["Quadratic Equations"] and only_one["not_in_file"] == 2


def test_absent_column(env):
    admin = client_as("admin")
    aid = make(env)
    put(admin, aid, [cell(env, "Asha", 0, 9), cell(env, "Bela", 0, 4)])
    out = commit(admin, aid, "admission_no,Polynomials,Quadratic Equations,absent\nA0,,,yes\nA1,6,,\nA2,,,no\n").json()
    assert out["counts"] == dict(update=2, unchanged=1, error=0)                                                    # Chitra: 'no' on someone present = no change
    assert marks_of(admin, aid, "Asha") == (None, None, True)                                                       # absent clears her 9
    assert marks_of(admin, aid, "Bela") == (6, None, False)
    r = preview(admin, aid, "admission_no,Polynomials,absent\nA0,5,\n").json()
    assert "currently absent. Put 'no' in the absent column" in r["rows"][0]["errors"][0]
    r = preview(admin, aid, "admission_no,Polynomials,absent\nA1,5,yes\n").json()
    assert "Marked absent but marks were given as well" in r["rows"][0]["errors"][0]
    ok = commit(admin, aid, "admission_no,Polynomials,absent\nA0,5,no\n").json()                                    # un-absent and enter in one row
    assert ok["counts"]["update"] == 1 and marks_of(admin, aid, "Asha") == (5, None, False)


def test_other_file_formats(env):
    admin = client_as("admin")
    aid = make(env)
    out = commit(admin, aid, "﻿admission_no;Polynomials;Quadratic Equations\nA0;7,5;3,25\n").json()          # BOM, semicolons, decimal commas
    assert out["counts"]["update"] == 1 and marks_of(admin, aid, "Asha") == (7.5, 3.25, False)
    commit(admin, aid, "admission_no\tPolynomials\nA1\t8\n")
    assert marks_of(admin, aid, "Bela")[0] == 8                                                                      # tabs
    assert commit(admin, aid, "admission_no,Polynomials\nA2,7.555\n").status_code == 200
    assert marks_of(admin, aid, "Chitra")[0] == 7.56                                                                 # rounded half up like typing


def test_file_level_problems(env):
    admin = client_as("admin")
    aid = make(env)
    r = preview(admin, aid, "name,Polynomials\nAsha,5\n")
    assert r.status_code == 422 and "needs an admission_no column" in r.json()["detail"]
    r = preview(admin, aid, "admission_no,Maths,Science\nA0,5,5\n")
    assert r.status_code == 422 and "No column matches a topic" in r.json()["detail"] and "Polynomials" in r.json()["detail"]
    assert preview(admin, aid, "").status_code == 422
    big = "admission_no,Polynomials\n" + "".join("A0,1\n" for _ in range(5001))
    assert preview(admin, aid, big).status_code == 413


def test_locked_sheets_refuse_imports(env):
    admin = client_as("admin")
    aid = make(env)
    with env.Session() as s:
        s.get(Assessment, aid).status = "published"
        s.commit()
    for fn in (preview, commit):
        r = fn(admin, aid, "admission_no,Polynomials\nA0,5\n")
        assert r.status_code == 409 and "locked" in r.json()["detail"]


def test_teachers_import_only_for_their_own_sections(env):
    sen, rao, idle = client_as("sen"), client_as("rao"), client_as("idle")
    aid = make(env, "admin")
    t = sen.get(M + "/assessments/%d/import/template" % aid).text.strip().splitlines()
    assert [ln.split(",")[1] for ln in t[1:]] == ["Asha", "Chitra"]                                                  # sen's template has section A only
    out = commit(sen, aid, "admission_no,Polynomials\nA0,5\nA1,5\n").json()                                          # A1 = Bela, section B
    assert out["counts"] == dict(update=1, unchanged=0, error=1)
    assert "No student with admission number A1 is on this sheet for you" in out["rows"][1]["errors"][0]
    assert marks_of(rao, aid, "Asha")[0] == 5 and marks_of(rao, aid, "Bela")[0] is None
    assert commit(rao, aid, "admission_no,Polynomials\nA1,6\n").json()["counts"]["update"] == 1
    assert preview(idle, aid, "admission_no,Polynomials\nA0,1\n").status_code == 403
    assert idle.get(M + "/assessments/%d/import/template" % aid).status_code == 403


def test_access_control(env):
    aid = make(env)
    assert TestClient(app).post(M + "/assessments/%d/import/preview" % aid, json=dict(csv="x")).status_code == 401
    assert client_as("ladmin").get(M + "/assessments/%d/import/template" % aid).status_code == 404
    assert client_as("admin").post(M + "/assessments/999999/import/commit", json=dict(csv="x"), headers=H).status_code == 404


def test_an_imported_sheet_can_be_published(env):
    admin = client_as("admin")
    aid = make(env)
    text = "admission_no,Polynomials,Quadratic Equations,absent\nA0,10,6,\nA1,,,yes\nA2,3,2,\n"
    assert commit(admin, aid, text).json()["counts"]["update"] == 3
    assert sheet(admin, aid)["summary"]["complete"] is True
    r = admin.post(M + "/assessments/%d/publish" % aid, headers=H)
    assert r.status_code == 200 and r.json()["scores"] == 6 and r.json()["absent"] == 1
