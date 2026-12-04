"""the school's own additions to the ready-made subject list

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-01 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0013'
down_revision: Union[str, None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('school_subject',
                    sa.Column('school_subject_id', sa.Integer(), nullable=False),
                    sa.Column('name', sa.String(length=100), nullable=False),
                    sa.Column('school_id', sa.Integer(), nullable=False),
                    sa.ForeignKeyConstraint(['school_id'], ['school.school_id']),
                    sa.PrimaryKeyConstraint('school_subject_id'),
                    sa.UniqueConstraint('school_id', 'name', name='uq_school_subject'))
    with op.batch_alter_table('school_subject', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_school_subject_school_id'), ['school_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('school_subject', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_school_subject_school_id'))
    op.drop_table('school_subject')
