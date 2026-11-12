"""M4 step 5: the ERP adapter interface (contract check, database source, choice by environment, sync hardening)."""
import csv
import sqlite3
from datetime import date

import pytest
import sqlalchemy
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import db as dbmod
from app.db import init_db
from app.main import app
from app.models import Enrolment, Score, Section, Student
from app.services.board_templates import clone_template_to_school
from app.services.erp_sources import DbApiErpSource, ErpNotConfigured, describe_source, source_from_env
from app.services.erp_sync import Checked, CsvErpSource, ErpContractError, sync_school
from app.services.jobs import JobRunner, set_runner
from scripts.demo_data import build_rows, write_csvs

ADMIN = {"X-Role": "admin", "X-School-Id": "1", "X-User": "Principal"}
TABLES = ("students", "enrolments", "exams", "marks")


@pytest.fixture()
def erp_dir(tmp_path):
    write_csvs(tmp_path, build_rows(n_random=3))
    return tmp_path


@pytest.fixture()
def seeded(session):
    clone_template_to_school(session, 1, "CBSE")
    session.commit()
    return session


def totals(session):
    return (session.scalar(select(func.count()).select_from(Student)), session.scalar(select(func.count()).select_from(Score)),
            session.scalar(select(func.count()).select_from(Enrolment)))


# ------------------------------------------------------------ contract check
class Stub:
    def __init__(self, **tables):
        self.t = tables

    def students(self): return self.t.get("students", [])
    def enrolments(self): return self.t.get("enrolments", [])
    def exams(self): return self.t.get("exams", [])
    def marks(self): return self.t.get("marks", [])


def test_a_missing_column_is_named_in_plain_words(seeded):
    with pytest.raises(ErpContractError) as e:
        sync_school(seeded, 1, Stub(students=[{"erp_student_ref": "S1", "full_name": "Asha"}]))
    assert "'students' data is missing the column 'name'" in str(e.value) and "It has: erp_student_ref, full_name" in str(e.value)
    with pytest.raises(ErpContractError) as e:
        sync_school(seeded, 1, Stub(exams=[{"erp_exam_ref": "E1"}]))
    assert "missing the columns" in str(e.value) and "'grade'" in str(e.value) and "'max_marks'" in str(e.value)


def test_a_missing_file_or_a_failing_source_is_reported_not_crashed(seeded, tmp_path):
    with pytest.raises(ErpContractError) as e:
        sync_school(seeded, 1, CsvErpSource(tmp_path))                                  # an empty folder
    assert "'students' data was not found" in str(e.value) and "students.csv" in str(e.value)

    class Broken(Stub):
        def marks(self): raise RuntimeError("connection refused")
    with pytest.raises(ErpContractError) as e:
        sync_school(seeded, 1, Broken())
    assert "Could not read the ERP 'marks' data: connection refused" in str(e.value)


def test_empty_tables_and_optional_columns_are_fine(seeded):
    res = sync_school(seeded, 1, Stub(students=[{"erp_student_ref": "S1", "name": "Asha"}]))     # no admission_no, nothing else
    assert res.students_added == 1 and res.errors == []


def test_each_table_is_read_once(seeded, erp_dir):
    calls = []

    class Counting(CsvErpSource):
        def _read(self, name):
            calls.append(name)
            return super()._read(name)
    sync_school(seeded, 1, Counting(erp_dir))
    assert sorted(calls) == sorted(TABLES)


# --------------------------------------------------------- a database source
@pytest.fixture()
def erp_db(tmp_path, erp_dir):
    """A little 'ERP' database (SQLite standing in for MySQL) holding the same data as the CSV folder, under the ERP's own column names."""
    path = tmp_path / "erp.db"
    con = sqlite3.connect(path)
    con.executescript("""
        CREATE TABLE stu (id TEXT, full_name TEXT, adm_no TEXT);
        CREATE TABLE enr (stu_id TEXT, class_no INTEGER, year TEXT, sec TEXT, state TEXT);
        CREATE TABLE exm (code TEXT, class_no INTEGER, year TEXT, subj TEXT, kind TEXT, title TEXT, held_on TEXT, total REAL, live INTEGER);
        CREATE TABLE mrk (exam TEXT, stu_id TEXT, topic TEXT, got REAL, total REAL, absent INTEGER);
    """)
    rd = lambda n: list(csv.DictReader(open(erp_dir / ("%s.csv" % n))))  # noqa: E731
    con.executemany("INSERT INTO stu VALUES (?,?,?)", [(r["erp_student_ref"], r["name"], r["admission_no"]) for r in rd("students")])
    con.executemany("INSERT INTO enr VALUES (?,?,?,?,?)", [(r["erp_student_ref"], int(r["grade"]), r["academic_year"], r["section"], r["status"]) for r in rd("enrolments")])
    con.executemany("INSERT INTO exm VALUES (?,?,?,?,?,?,?,?,?)", [(r["erp_exam_ref"], int(r["grade"]), r["academic_year"], r["subject"], r["type"], r["title"], r["date"],
                                                                   float(r["max_marks"]), 1 if r["published"] == "true" else 0) for r in rd("exams")])
    con.executemany("INSERT INTO mrk VALUES (?,?,?,?,?,?)", [(r["erp_exam_ref"], r["erp_student_ref"], r["topic"], float(r["marks_obtained"]), float(r["max_marks"]),
                                                              1 if r["absent"] == "true" else 0) for r in rd("marks")])
    con.commit()
    con.close()
    queries = {
        "students": "SELECT id AS erp_student_ref, full_name AS name, adm_no AS admission_no FROM stu",
        "enrolments": "SELECT stu_id AS erp_student_ref, class_no AS grade, year AS academic_year, sec AS section, state AS status FROM enr",
        "exams": "SELECT code AS erp_exam_ref, class_no AS grade, year AS academic_year, subj AS subject, kind AS type, title, held_on AS date, total AS max_marks, live AS published FROM exm",
        "marks": "SELECT exam AS erp_exam_ref, stu_id AS erp_student_ref, topic, got AS marks_obtained, total AS max_marks, absent FROM mrk",
    }
    return lambda: sqlite3.connect(path), queries


def test_a_database_source_gives_the_same_result_as_the_csv_source(session, erp_dir, erp_db):
    connect, queries = erp_db
    clone_template_to_school(session, 1, "CBSE")
    clone_template_to_school(session, 2, "CBSE")
    session.commit()
    csv_res = sync_school(session, 1, CsvErpSource(erp_dir))
    db_res = sync_school(session, 2, DbApiErpSource(connect, queries))
    assert (csv_res.students_added, csv_res.assessments_added, csv_res.scores_added, csv_res.errors) == \
           (db_res.students_added, db_res.assessments_added, db_res.scores_added, db_res.errors) and db_res.scores_added > 100
    one = sorted((sc.marks_obtained, sc.max_marks, sc.absent_flag) for sc in session.scalars(select(Score).where(Score.school_id == 1)))
    two = sorted((sc.marks_obtained, sc.max_marks, sc.absent_flag) for sc in session.scalars(select(Score).where(Score.school_id == 2)))
    assert one == two                                                                     # typed values (REAL, INTEGER 1/0) became exactly what the CSV gave
    again = sync_school(session, 2, DbApiErpSource(connect, queries))
    assert (again.students_added, again.scores_added, again.scores_updated) == (0, 0, 0)


def test_the_database_source_only_accepts_selects_and_needs_all_four_queries(erp_db):
    connect, queries = erp_db
    with pytest.raises(ErpNotConfigured, match="must be a SELECT"):
        DbApiErpSource(connect, dict(queries, marks="DELETE FROM mrk"))
    with pytest.raises(ErpNotConfigured, match="needs a query for: marks"):
        DbApiErpSource(connect, {k: v for k, v in queries.items() if k != "marks"})
    assert DbApiErpSource(connect, dict(queries, students="WITH x AS (SELECT 1) " + queries["students"])).students() is not None


def test_a_database_source_with_a_misnamed_alias_is_reported_clearly(seeded, erp_db):
    connect, queries = erp_db
    bad = dict(queries, students="SELECT id AS erp_student_ref, full_name AS fullname FROM stu")
    with pytest.raises(ErpContractError, match="missing the column 'name'"):
        sync_school(seeded, 1, DbApiErpSource(connect, bad))


# ------------------------------------------------- the choice, from environment
def test_default_is_the_csv_folder(monkeypatch, erp_dir):
    monkeypatch.delenv("ERP_SOURCE", raising=False)
    monkeypatch.setenv("ERP_DIR", str(erp_dir))
    assert isinstance(source_from_env(), CsvErpSource)
    assert describe_source() == dict(kind="csv", ready=True, detail=None)


@pytest.mark.parametrize("env,fragment", [
    (dict(ERP_SOURCE="csv", ERP_DIR="/nonexistent/erp"), "does not exist"),
    (dict(ERP_SOURCE="none"), "No ERP is connected"),
    (dict(ERP_SOURCE="oracle"), "Unknown ERP_SOURCE 'oracle'"),
    (dict(ERP_SOURCE="mysql"), "needs these environment variables: MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE"),
])
def test_unusable_configurations_say_what_to_fix(monkeypatch, env, fragment):
    for k in ("ERP_SOURCE", "ERP_DIR", "MYSQL_HOST", "MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE", "ERP_SQL_DIR"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    with pytest.raises(ErpNotConfigured, match=fragment):
        source_from_env()
    d = describe_source()
    assert d["ready"] is False and fragment in d["detail"]


def test_mysql_needs_its_driver_and_its_sql_files(monkeypatch, tmp_path):
    for k, v in dict(ERP_SOURCE="mysql", MYSQL_HOST="h", MYSQL_USER="u", MYSQL_PASSWORD="p", MYSQL_DATABASE="d").items():
        monkeypatch.setenv(k, v)
    import builtins
    real_import = builtins.__import__
    monkeypatch.setattr(builtins, "__import__", lambda n, *a, **k: (_ for _ in ()).throw(ImportError()) if n == "pymysql" else real_import(n, *a, **k))
    with pytest.raises(ErpNotConfigured, match="'pymysql' package"):
        source_from_env()
    monkeypatch.setattr(builtins, "__import__", real_import)
    import sys
    import types
    monkeypatch.setitem(sys.modules, "pymysql", types.SimpleNamespace(connect=lambda **k: None))
    with pytest.raises(ErpNotConfigured, match="ERP_SQL_DIR"):
        source_from_env()
    monkeypatch.setenv("ERP_SQL_DIR", str(tmp_path))
    with pytest.raises(ErpNotConfigured, match="no students.sql"):
        source_from_env()
    for t in TABLES:
        (tmp_path / ("%s.sql" % t)).write_text("SELECT 1 AS x")
    assert isinstance(source_from_env(), DbApiErpSource)
    assert describe_source()["ready"] is True


# --------------------------------------------------------- sync hardening
def test_sections_found_on_enrolments_are_created_once(seeded, erp_dir):
    assert seeded.scalar(select(func.count()).select_from(Section)) == 0
    res = sync_school(seeded, 1, CsvErpSource(erp_dir))
    seeded.commit()
    names = [s.name for s in seeded.scalars(select(Section))]
    assert res.sections_added == len(names) >= 1 and set(names) <= {"A", "B", "C"}
    assert sync_school(seeded, 1, CsvErpSource(erp_dir)).sections_added == 0


def test_a_student_added_by_hand_is_linked_not_duplicated(seeded, erp_dir):
    first = list(csv.DictReader(open(erp_dir / "students.csv")))[0]
    manual = Student(school_id=1, erp_student_ref=first["admission_no"], name="Typed by hand", admission_no=first["admission_no"].lower())
    seeded.add(manual)
    seeded.commit()
    before = seeded.scalar(select(func.count()).select_from(Student))
    res = sync_school(seeded, 1, CsvErpSource(erp_dir))
    seeded.commit()
    assert res.students_linked == 1 and res.students_added == len(list(csv.DictReader(open(erp_dir / "students.csv")))) - 1
    assert seeded.scalar(select(func.count()).select_from(Student)) == before + res.students_added            # no duplicate
    seeded.refresh(manual)
    assert manual.erp_student_ref == first["erp_student_ref"] and manual.name == first["name"]               # same person, now known by the ERP's reference
    assert seeded.scalar(select(func.count()).select_from(Score).where(Score.student_id == manual.student_id)) > 0
    assert sync_school(seeded, 1, CsvErpSource(erp_dir)).students_linked == 0


def test_bad_rows_are_skipped_and_reported_without_stopping_the_sync(seeded):
    src = Stub(
        students=[{"erp_student_ref": "S1", "name": "Asha", "admission_no": "A1"}],
        enrolments=[{"erp_student_ref": "S1", "grade": "ten", "academic_year": "2026-27"}, {"erp_student_ref": "S1", "grade": "10", "academic_year": "2026-27", "section": "A"}],
        exams=[dict(erp_exam_ref="E1", grade="10", academic_year="2026-27", subject="Mathematics", type="Unit test", title="Bad date", date="15/07/2026", max_marks="10"),
               dict(erp_exam_ref="E2", grade="10", academic_year="2026-27", subject="Mathematics", type="Unit test", title="Good", date="2026-07-15", max_marks="10"),
               dict(erp_exam_ref="E3", grade="10", academic_year="2026-27", subject="Mathematics", type="Unit test", title="Bad max", date="2026-07-16", max_marks="ten")],
        marks=[dict(erp_exam_ref="E2", erp_student_ref="S1", topic="Polynomials", marks_obtained="x", max_marks="10"),
               dict(erp_exam_ref="E2", erp_student_ref="S1", topic="Quadratic Equations", marks_obtained="7", max_marks="10")])
    res = sync_school(seeded, 1, src)
    assert res.assessments_added == 1 and res.scores_added == 1 and res.students_added == 1 and res.enrolments_added == 1
    joined = " | ".join(res.errors)
    assert "grade 'ten' is not a number" in joined and "exam E1 skipped" in joined and "exam E3 skipped" in joined and "mark skipped (E2, S1, Polynomials): not a number" in joined


# --------------------------------------------------------------- the endpoints
@pytest.fixture()
def api(erp_dir, monkeypatch):
    engine = sqlalchemy.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    monkeypatch.setattr(dbmod, "_engine", engine)
    init_db(engine)
    set_runner(JobRunner(synchronous=True))
    monkeypatch.delenv("ERP_SOURCE", raising=False)
    monkeypatch.setenv("ERP_DIR", str(erp_dir))
    with sessionmaker(engine)() as s:
        from app.models import School
        s.add(School(school_id=1, name="Demo", board="CBSE", academic_year_start=date(2026, 4, 1)))
        s.flush()
        clone_template_to_school(s, 1, "CBSE")
        s.commit()
    yield TestClient(app)
    set_runner(None)


def test_status_endpoint(api, monkeypatch):
    assert api.get("/erp/status", headers=ADMIN).json() == dict(kind="csv", ready=True, detail=None)
    monkeypatch.setenv("ERP_SOURCE", "none")
    d = api.get("/erp/status", headers=ADMIN).json()
    assert d["ready"] is False and "No ERP is connected" in d["detail"]
    assert api.get("/erp/status", headers={"X-Role": "teacher", "X-School-Id": "1"}).status_code == 403


def test_sync_runs_and_reports_what_it_linked_and_created(api):
    r = api.post("/sync", json={}, headers=ADMIN)
    assert r.status_code == 202
    j = api.get("/jobs/%d" % r.json()["job_id"], headers=ADMIN).json()
    assert j["status"] == "done" and j["result"]["students_added"] == 4 and j["result"]["sections_added"] >= 1 and j["result"]["errors"] == []


def test_sync_with_no_erp_answers_plainly_and_a_broken_source_fails_the_job_readably(api, monkeypatch, erp_dir):
    monkeypatch.setenv("ERP_SOURCE", "none")
    r = api.post("/sync", json={}, headers=ADMIN)
    assert r.status_code == 409 and "No ERP is connected" in r.json()["detail"]
    monkeypatch.setenv("ERP_SOURCE", "csv")
    (erp_dir / "students.csv").write_text("erp_student_ref,full_name\nS1,Asha\n")
    r = api.post("/sync", json={}, headers=ADMIN)
    j = api.get("/jobs/%d" % r.json()["job_id"], headers=ADMIN).json()
    assert j["status"] == "failed" and "missing the column 'name'" in j["error"]
