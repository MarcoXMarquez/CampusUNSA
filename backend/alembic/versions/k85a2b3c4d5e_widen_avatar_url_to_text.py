"""Widen user_profiles.avatar_url from String(500) to Text for resized WebP data URLs."""

import sqlalchemy as sa
from alembic import op

revision = "k85a2b3c4d5e"
down_revision = "k84a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "user_profiles",
        "avatar_url",
        existing_type=sa.String(length=500),
        type_=sa.Text(),
        existing_nullable=True,
    )


def downgrade() -> None:
    op.alter_column(
        "user_profiles",
        "avatar_url",
        existing_type=sa.Text(),
        type_=sa.String(length=500),
        existing_nullable=True,
    )
