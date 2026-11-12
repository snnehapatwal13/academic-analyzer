"""Which ERP the sync reads from, chosen by environment variables, and a database-backed source.

ERP_SOURCE=csv     (default)  CSV files in ERP_DIR (default data/erp): students.csv, enrolments.csv, exams.csv, marks.csv
ERP_SOURCE=mysql              a MySQL database: connection in MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE,
                              and one .sql file per table in ERP_SQL_DIR (students.sql, enrolments.sql, exams.sql, marks.sql), each a
                              SELECT whose column names (aliases) are exactly the contract's (see docs/ERP-ADAPTER.md).
ERP_SOURCE=none               no ERP: the sync endpoint answers that none is connected.

Everything is read-only: a source only ever runs SELECTs.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from app.services.erp_sync import CONTRACT, CsvErpSource, ErpContractError, ErpSource


class ErpNotConfigured(ValueError):
    """No usable ERP source is configured; the message says what is missing and is safe to show an admin."""


class DbApiErpSource:
    """Reads the four tables with SQL through any Python DB-API connection (pymysql for MySQL; sqlite3 in the tests).

    `connect` returns a new connection each time it is called, and every table read opens and closes its own, so the source is safe to use from the
    background job thread. `queries` maps each table name to a SELECT statement. Only SELECTs are accepted."""

    def __init__(self, connect: Callable[[], Any], queries: Dict[str, str]):
        missing = [t for t in CONTRACT if t not in queries or not queries[t].strip()]
        if missing:
            raise ErpNotConfigured("The ERP needs a query for: %s." % ", ".join(missing))
        for table, sql in queries.items():
            if not sql.lstrip().lower().startswith(("select", "with")):
                raise ErpNotConfigured("The ERP query for '%s' must be a SELECT. The sync never writes to the ERP." % table)
        self._connect, self._queries = connect, queries

    def _read(self, table: str) -> List[dict]:
        conn = self._connect()
        try:
            cur = conn.cursor()
            cur.execute(self._queries[table])
            names = [d[0] for d in cur.description]
            return [dict(zip(names, row)) for row in cur.fetchall()]
        finally:
            conn.close()

    @staticmethod
    def _text(rows: List[dict]) -> List[dict]:
        """Dates and numbers from a database arrive typed; the sync expects the same text a CSV would give."""
        return [{k: ("" if v is None else (v.isoformat() if hasattr(v, "isoformat") else str(v) if not isinstance(v, str) else v)) for k, v in r.items()} for r in rows]

    def students(self): return self._text(self._read("students"))
    def enrolments(self): return self._text(self._read("enrolments"))
    def exams(self): return self._text(self._read("exams"))
    def marks(self): return self._text(self._read("marks"))


def _kind() -> str:
    return os.environ.get("ERP_SOURCE", "csv").strip().lower() or "csv"


def _mysql_connect() -> Callable[[], Any]:
    needed = ["MYSQL_HOST", "MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"]
    missing = [n for n in needed if not os.environ.get(n)]
    if missing:
        raise ErpNotConfigured("ERP_SOURCE=mysql needs these environment variables: %s." % ", ".join(missing))
    try:
        import pymysql  # type: ignore  # only needed when a MySQL ERP is really connected
    except ImportError:
        raise ErpNotConfigured("ERP_SOURCE=mysql needs the 'pymysql' package installed (pip install pymysql).")
    return lambda: pymysql.connect(host=os.environ["MYSQL_HOST"], port=int(os.environ.get("MYSQL_PORT", "3306")), user=os.environ["MYSQL_USER"],
                                   password=os.environ["MYSQL_PASSWORD"], database=os.environ["MYSQL_DATABASE"], connect_timeout=10, read_timeout=300)


def _sql_dir() -> Dict[str, str]:
    d = Path(os.environ.get("ERP_SQL_DIR", ""))
    if not os.environ.get("ERP_SQL_DIR") or not d.is_dir():
        raise ErpNotConfigured("ERP_SOURCE=mysql needs ERP_SQL_DIR to point at a folder with students.sql, enrolments.sql, exams.sql and marks.sql.")
    out = {}
    for table in CONTRACT:
        f = d / ("%s.sql" % table)
        if not f.is_file():
            raise ErpNotConfigured("ERP_SQL_DIR has no %s.sql." % table)
        out[table] = f.read_text(encoding="utf-8")
    return out


def source_from_env() -> ErpSource:
    """The configured source, or ErpNotConfigured saying what to fix. Does not connect yet."""
    kind = _kind()
    if kind == "csv":
        d = Path(os.environ.get("ERP_DIR", "data/erp"))
        if not d.is_dir():
            raise ErpNotConfigured("ERP_SOURCE=csv, but the folder '%s' does not exist." % d)
        return CsvErpSource(d)
    if kind == "mysql":
        return DbApiErpSource(_mysql_connect(), _sql_dir())
    if kind == "none":
        raise ErpNotConfigured("No ERP is connected to this installation (ERP_SOURCE=none).")
    raise ErpNotConfigured("Unknown ERP_SOURCE '%s'. Use csv, mysql or none." % kind)


def describe_source() -> Dict[str, Optional[str]]:
    """For the admin screen: which source is configured and whether it looks usable. Does not read any data."""
    kind = _kind()
    try:
        source_from_env()
        return dict(kind=kind, ready=True, detail=None)
    except ErpNotConfigured as e:
        return dict(kind=kind, ready=False, detail=str(e))
