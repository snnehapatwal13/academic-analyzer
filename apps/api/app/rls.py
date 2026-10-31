"""PostgreSQL row-level security: the database itself refuses to show or write another school's rows.

The school_id filters in the queries stay (they are what SQLite and the tests rely on). RLS is the second lock: a bug in one
query cannot leak a neighbouring school's marks, because the policy compares every row's school_id with the school the current
transaction was started for.

How the school reaches the database:
  * a web request  -> deps.get_ctx calls bind(session, school_id) once it knows who is asking
  * a background job -> session_scope(school_id=...)
  * a command-line tool that spans schools (seed, run_pipeline) -> session_scope(bypass=True)
A session that is bound to nothing sees no rows at all (fail closed).

RLS is skipped for superusers and for roles with BYPASSRLS, so run the API as an ordinary role (see docs/RUNBOOKS.md).
SQLite has no RLS: everything here is a no-op there.
"""
from __future__ import annotations

import os
from typing import Optional

from sqlalchemy import event
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Session

# The tables that hold student data and results. Structure tables (class, subject, topic ...) are not secret from a school's own staff
# and are looked up before the school is known (login, invitations), so they stay on the school_id filters alone.
RLS_TABLES = ("score", "performance_record", "prediction_record", "recommendation", "intervention", "student_request", "mark_draft", "notification")

_SAME_SCHOOL = ("(school_id = nullif(current_setting('app.school_id', true), '')::integer "
                "OR coalesce(current_setting('app.bypass', true), '') = 'on')")

# Tests set this so fixtures that insert rows through a plain session keep working; request sessions are still bound and enforced.
DEFAULT_BYPASS = os.environ.get("RLS_DEFAULT_BYPASS") == "1"


def enable_rls(conn: Connection) -> None:
    if conn.dialect.name != "postgresql":
        return
    for t in RLS_TABLES:
        conn.exec_driver_sql("ALTER TABLE %s ENABLE ROW LEVEL SECURITY" % t)
        conn.exec_driver_sql("ALTER TABLE %s FORCE ROW LEVEL SECURITY" % t)           # the app role owns the tables; without FORCE the owner is exempt
        conn.exec_driver_sql("DROP POLICY IF EXISTS tenant_isolation ON %s" % t)
        conn.exec_driver_sql("CREATE POLICY tenant_isolation ON %s USING %s WITH CHECK %s" % (t, _SAME_SCHOOL, _SAME_SCHOOL))


def disable_rls(conn: Connection) -> None:
    if conn.dialect.name != "postgresql":
        return
    for t in RLS_TABLES:
        conn.exec_driver_sql("DROP POLICY IF EXISTS tenant_isolation ON %s" % t)
        conn.exec_driver_sql("ALTER TABLE %s NO FORCE ROW LEVEL SECURITY" % t)
        conn.exec_driver_sql("ALTER TABLE %s DISABLE ROW LEVEL SECURITY" % t)


def _apply(connection: Connection, school_id: Optional[int], bypass: bool) -> None:
    # is_local=true: the setting dies with the transaction, so a pooled connection never carries one request's school into the next
    connection.exec_driver_sql("select set_config('app.school_id', %s, true), set_config('app.bypass', %s, true)",
                               ("" if school_id is None else str(int(school_id)), "on" if bypass else "off"))


def bind(session: Session, school_id: Optional[int] = None, bypass: bool = False) -> None:
    """Tie this session to one school (or to all of them, for tools). Applies to the transaction already open and to every later one."""
    session.info["rls_school_id"] = school_id
    session.info["rls_bypass"] = bypass
    session.info["rls_bound"] = True
    if session.get_bind().dialect.name == "postgresql" and session.in_transaction():
        _apply(session.connection(), school_id, bypass)


@event.listens_for(Session, "after_begin")
def _on_begin(session: Session, transaction, connection: Connection) -> None:
    if connection.dialect.name != "postgresql":
        return
    if session.info.get("rls_bound"):
        _apply(connection, session.info.get("rls_school_id"), bool(session.info.get("rls_bypass")))
    elif DEFAULT_BYPASS:
        _apply(connection, None, True)
    else:
        _apply(connection, None, False)              # fail closed: no school, no rows
