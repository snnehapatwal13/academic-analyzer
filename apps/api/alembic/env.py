"""Alembic environment: the database URL comes from DB_URL (same variable the app uses); the schema comes from the models."""
import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

from app import models  # noqa: F401  (registers every table on Base.metadata)
from app.db import DEFAULT_DB_URL, Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def url() -> str:
    """Migrations run as the database owner when MIGRATE_DB_URL is set (the app itself connects as a more restricted role)."""
    return os.environ.get("MIGRATE_DB_URL") or os.environ.get("DB_URL", DEFAULT_DB_URL)


def run_migrations_offline() -> None:
    context.configure(url=url(), target_metadata=target_metadata, literal_binds=True, dialect_opts={"paramstyle": "named"},
                      compare_type=True, render_as_batch=url().startswith("sqlite"))
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True,
                          render_as_batch=url().startswith("sqlite"))
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
