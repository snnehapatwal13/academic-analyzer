import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app.db import init_db
from app.main import app
from app.models import Class, Student
from app.services.board_templates import clone_template_to_school
from app.services.erp_sync import CsvErpSource, sync_school
from app.services.jobs import JobRunner, set_runner
from app.services.pipeline import run_school
from scripts.demo_data import build_rows, merge_rows, write_csvs
from fastapi.testclient import TestClient

ADMIN = {"X-Role": "admin", "X-School-Id": "1"}


@pytest.fixture()
def two(tmp_path, monkeypatch):
    import sqlalchemy
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    set_runner(JobRunner(synchronous=True))
    write_csvs(tmp_path, merge_rows(build_rows(5, grade=10), build_rows(4, grade=9)))
    with sessionmaker(engine)() as s:
        for g in (9, 10):
            clone_template_to_school(s, 1, "CBSE", grade=g)
        res = sync_school(s, 1, CsvErpSource(tmp_path))
        s.commit()
        run_school(s, 1)
        s.commit()
        assert res.errors == []
    yield TestClient(app)
    set_runner(None)


def test_demo_data_for_two_classes_never_clashes():
    a, b = build_rows(5, grade=10), build_rows(4, grade=9)
    assert {s["erp_student_ref"] for s in a["students"]}.isdisjoint({s["erp_student_ref"] for s in b["students"]})
    assert {e["erp_exam_ref"] for e in a["exams"]}.isdisjoint({e["erp_exam_ref"] for e in b["exams"]})
    assert {s["admission_no"] for s in a["students"]}.isdisjoint({s["admission_no"] for s in b["students"]})
    assert "Student A" not in {s["name"] for s in b["students"]} and {e["grade"] for e in b["enrolments"]} == {9}


def test_classes_endpoint_lists_both_and_bundles_are_separate(two):
    c = two
    classes = c.get("/classes", headers=ADMIN).json()
    assert [x["grade"] for x in classes] == [9, 10]
    b9 = c.get("/classes/%d/bundle" % classes[0]["class_id"], headers=ADMIN).json()
    b10 = c.get("/classes/%d/bundle" % classes[1]["class_id"], headers=ADMIN).json()
    assert b9["class"]["grade"] == 9 and len(b9["students"]) == 4 and b10["class"]["grade"] == 10 and len(b10["students"]) == 6
    n9 = {s["student"]["name"] for s in b9["students"]}
    n10 = {s["student"]["name"] for s in b10["students"]}
    assert n9.isdisjoint(n10) and "Student A" in n10
    assert b9["today"] == b10["today"] == "2027-01-12"
    assert {x["subject_id"] for x in b9["assessments"]}.isdisjoint({x["subject_id"] for x in b10["assessments"]})   # each class owns its subjects


def test_class_views_only_show_their_own_students(two):
    c = two
    c9, c10 = [x["class_id"] for x in c.get("/classes", headers=ADMIN).json()]
    s9 = {r["student_id"] for r in c.get("/classes/%d/students" % c9, headers=ADMIN).json()}
    s10 = {r["student_id"] for r in c.get("/classes/%d/students" % c10, headers=ADMIN).json()}
    assert len(s9) == 4 and len(s10) == 6 and s9.isdisjoint(s10)
    st9 = c.get("/classes/%d/summary" % c9, headers=ADMIN).json()
    st10 = c.get("/classes/%d/summary" % c10, headers=ADMIN).json()
    assert st9["students"] == 4 and st9["high"] + st9["medium"] + st9["low"] == 4 and st10["students"] == 6
    sub = c.get("/classes/%d/bundle" % c9, headers=ADMIN).json()["structure"][0]["id"]
    q = c.get("/classes/%d/risk-queue?subject_id=%d" % (c9, sub), headers=ADMIN).json()["queue"]
    assert {r["student_id"] for r in q} == s9


def test_class_nine_is_an_independent_copy_of_the_structure(two):
    c = two
    c9, c10 = [x["class_id"] for x in c.get("/classes", headers=ADMIN).json()]
    s9 = c.get("/structure?class_id=%d" % c9, headers=ADMIN).json()
    s10 = c.get("/structure?class_id=%d" % c10, headers=ADMIN).json()
    dom = s9[1]["domains"][0]
    assert c.post("/topics", json={"domain_id": dom["id"], "name": "Waves", "exam_weight": 0.02}, headers=ADMIN).status_code == 201
    topics = lambda s: {t["name"] for sub in s for d in sub["domains"] for t in d["topics"]}
    assert "Waves" in topics(c.get("/structure?class_id=%d" % c9, headers=ADMIN).json())
    assert "Waves" not in topics(c.get("/structure?class_id=%d" % c10, headers=ADMIN).json())
