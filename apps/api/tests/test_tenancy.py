from datetime import date

from sqlalchemy import inspect

from app.db import Base, scoped
from app.models import Class, School, Student


def test_all_prd_tables_exist(session):
    names = set(inspect(session.get_bind()).get_table_names())
    prd = {"school", "class", "subject", "domain", "topic", "student", "enrolment", "assessment_type",
           "assessment", "question", "question_topic", "score", "performance_record", "prediction_record",
           "recommendation", "intervention", "analytics_config"}
    assert prd <= names


def test_every_table_except_school_has_school_id():
    for name, table in Base.metadata.tables.items():
        if name not in ("school", "user", "refresh_token", "password_reset", "audit_log"):    # identity tables are cross-school by design
            assert "school_id" in table.c, name


def test_school_a_cannot_read_school_b(session):
    session.add_all([School(school_id=1, name="A", board="CBSE", academic_year_start=date(2026, 4, 1)),
                     School(school_id=2, name="B", board="ICSE", academic_year_start=date(2026, 4, 1))])
    session.flush()
    session.add_all([Student(school_id=1, erp_student_ref="x1", name="Asha"),
                     Student(school_id=2, erp_student_ref="x1", name="Ben"),
                     Class(school_id=2, grade=10, academic_year="2026-27")])
    session.commit()
    assert [s.name for s in session.scalars(scoped(Student, 1))] == ["Asha"]
    assert [s.name for s in session.scalars(scoped(Student, 2))] == ["Ben"]
    assert list(session.scalars(scoped(Class, 1))) == []
