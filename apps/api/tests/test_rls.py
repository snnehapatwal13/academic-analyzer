"""PLAN 1.9: PostgreSQL row-level security. Skipped on SQLite, which has no RLS (school_id filters are the only isolation there)."""
import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import sessionmaker

from app import db as dbmod
from app import rls
from app.models import Assessment, Score
from tests.test_api import STAFF, api  # noqa: F401  (the shared fixture)

pytestmark = pytest.mark.skipif(not __import__("os").environ.get("TEST_DB_URL", "").startswith("postgresql"), reason="needs PostgreSQL (make test-pg)")


def _session():
    return sessionmaker(dbmod._engine, expire_on_commit=False)()


@pytest.fixture()
def two_schools(api, monkeypatch):
    """The demo school (1) with its marks, plus a few marks belonging to school 2."""
    c, ids = api
    monkeypatch.setattr(rls, "DEFAULT_BYPASS", False)               # from here, a session bound to nothing sees nothing
    with _session() as s:
        rls.bind(s, bypass=True)
        template = s.scalars(select(Score).limit(1)).one()
        n1 = s.scalar(select(func.count()).select_from(Score).where(Score.school_id == 1))
        for i in range(3):
            s.add(Score(school_id=2, student_id=template.student_id, assessment_id=template.assessment_id, topic_id=template.topic_id,
                        marks_obtained=i, max_marks=10))
        s.commit()
    return c, ids, n1


def test_a_session_sees_only_its_own_school_even_without_a_filter(two_schools):
    _, _, n1 = two_schools
    with _session() as s:
        rls.bind(s, school_id=1)
        assert s.scalar(select(func.count()).select_from(Score)) == n1                    # an unfiltered query, and still only school 1
    with _session() as s:
        rls.bind(s, school_id=2)
        assert s.scalar(select(func.count()).select_from(Score)) == 3


def test_a_session_bound_to_nothing_sees_nothing(two_schools):
    with _session() as s:
        assert s.scalar(select(func.count()).select_from(Score)) == 0


def test_bypass_sees_every_school(two_schools):
    _, _, n1 = two_schools
    with _session() as s:
        rls.bind(s, bypass=True)
        assert s.scalar(select(func.count()).select_from(Score)) == n1 + 3


def test_writing_into_another_school_is_refused(two_schools):
    with _session() as s:
        rls.bind(s, school_id=1)
        tpl = s.scalars(select(Score).limit(1)).one()
        s.add(Score(school_id=2, student_id=tpl.student_id, assessment_id=tpl.assessment_id, topic_id=tpl.topic_id, marks_obtained=1, max_marks=10))
        with pytest.raises(DBAPIError, match="row-level security"):
            s.flush()


def test_updates_and_deletes_cannot_touch_another_school(two_schools):
    with _session() as s:
        rls.bind(s, school_id=1)
        assert s.execute(text("update score set marks_obtained = 0 where school_id = 2")).rowcount == 0
        assert s.execute(text("delete from score where school_id = 2")).rowcount == 0
    with _session() as s:
        rls.bind(s, school_id=2)
        assert s.scalar(select(func.count()).select_from(Score)) == 3


def test_the_school_does_not_leak_to_the_next_user_of_the_connection(two_schools):
    """Pooled connections are reused: one request's school must not survive into the next transaction."""
    with _session() as s:
        rls.bind(s, school_id=1)
        s.execute(select(func.count()).select_from(Score))
        s.commit()
        assert s.execute(text("select current_setting('app.school_id', true)")).scalar() == "1"      # same session, new transaction: re-applied
    with _session() as other:                                                                           # a different session, never bound
        assert other.execute(text("select coalesce(nullif(current_setting('app.school_id', true), ''), 'none')")).scalar() == "none"


def test_requests_are_bound_to_the_callers_school(two_schools, monkeypatch):
    """End to end: a handler that forgot its school_id filter still returns only the caller's rows."""
    c, ids, n1 = two_schools
    from app.services import views
    monkeypatch.setattr(views, "student_detail", lambda session, school_id, student_id: {"scores_visible": session.scalar(select(func.count()).select_from(Score))})
    got = c.get("/students/%d/report" % ids["a"], headers=STAFF).json()
    assert got["scores_visible"] == n1                                                                  # school 2's three extra marks are invisible


def test_the_policy_is_on_every_listed_table(two_schools):
    with _session() as s:
        rls.bind(s, bypass=True)
        rows = s.execute(text("select c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace "
                              "where n.nspname = current_schema() and c.relname = any(:t)"), {"t": list(rls.RLS_TABLES)}).all()
    assert sorted(r[0] for r in rows) == sorted(rls.RLS_TABLES)
    assert all(r[1] and r[2] for r in rows)
