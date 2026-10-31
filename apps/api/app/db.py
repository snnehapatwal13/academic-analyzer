"""Engine/session setup and tenant-scoped query helpers."""
from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Iterator, Type, TypeVar

from sqlalchemy import Select, create_engine, event, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

DEFAULT_DB_URL = "sqlite:///analytics.db"


class Base(DeclarativeBase):
    pass


T = TypeVar("T", bound=Base)


def make_engine(url: str | None = None) -> Engine:
    url = url or os.environ.get("DB_URL", DEFAULT_DB_URL)
    kwargs = {"connect_args": {"check_same_thread": False}} if url.startswith("sqlite") else {}
    engine = create_engine(url, **kwargs)
    if url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def _fk_on(dbapi_conn, _):  # enforce foreign keys in SQLite
            dbapi_conn.execute("PRAGMA foreign_keys=ON")

    return engine


_engine: Engine | None = None
_SessionLocal: sessionmaker | None = None


def get_engine() -> Engine:
    global _engine, _SessionLocal
    if _engine is None:
        _engine = make_engine()
        _SessionLocal = sessionmaker(_engine, expire_on_commit=False)
    return _engine


def init_db(engine: Engine | None = None) -> Engine:
    from app import models  # noqa: F401  (register tables)

    engine = engine or get_engine()
    Base.metadata.create_all(engine)
    return engine


@contextmanager
def session_scope(engine: Engine | None = None, school_id: int | None = None, bypass: bool = False) -> Iterator[Session]:
    """A unit of work. Give the school it works for (row-level security on PostgreSQL), or bypass=True for a tool that spans schools."""
    from app import rls

    engine = engine or get_engine()
    session = sessionmaker(engine, expire_on_commit=False)()
    if school_id is not None or bypass:
        rls.bind(session, school_id, bypass)
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def scoped(model: Type[T], school_id: int) -> Select:
    """Every read goes through here so no query is ever missing its school_id filter."""
    return select(model).where(model.school_id == school_id)  # type: ignore[attr-defined]
