"""notification table

Revision ID: 0010
Revises: 0009
Create Date: 2026-10-23 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0010'
down_revision: Union[str, None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'notification',
        sa.Column('notification_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('kind', sa.String(length=40), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('body', sa.String(length=1000), nullable=False),
        sa.Column('entity_type', sa.String(length=40), nullable=True),
        sa.Column('entity_id', sa.Integer(), nullable=True),
        sa.Column('read', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('school_id', sa.Integer(), sa.ForeignKey('school.school_id'), nullable=False),
        sa.PrimaryKeyConstraint('notification_id'),
    )
    op.create_index('ix_notif_school_user', 'notification', ['school_id', 'user_id'])
    op.create_index('ix_notification_created_at', 'notification', ['created_at'])
    op.create_index('ix_notification_school_id', 'notification', ['school_id'])
    op.create_index('ix_notification_user_id', 'notification', ['user_id'])


def downgrade() -> None:
    op.drop_index('ix_notification_user_id', table_name='notification')
    op.drop_index('ix_notification_school_id', table_name='notification')
    op.drop_index('ix_notification_created_at', table_name='notification')
    op.drop_index('ix_notif_school_user', table_name='notification')
    op.drop_table('notification')
