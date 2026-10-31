"""row-level security on the tables that hold student data (PostgreSQL only)

Revision ID: 0011
Revises: 0010
Create Date: 2026-10-31 12:00:00.000000

SQLite has no row-level security, so on SQLite this migration does nothing; school_id filters in the queries
are the only isolation there. See app/rls.py.
"""
from typing import Sequence, Union

from alembic import op

from app import rls

revision: str = '0011'
down_revision: Union[str, None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    rls.enable_rls(op.get_bind())


def downgrade() -> None:
    rls.disable_rls(op.get_bind())
