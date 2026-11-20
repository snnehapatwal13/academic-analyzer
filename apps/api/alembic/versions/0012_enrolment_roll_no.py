"""roll number on the enrolment

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-17 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0012'
down_revision: Union[str, None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('enrolment', sa.Column('roll_no', sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column('enrolment', 'roll_no')
