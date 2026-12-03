"""Add unique normalized username column to users for local sign-in credentials."""

import sqlalchemy as sa
from alembic import op

revision = "k81a2b3c4d5e"
down_revision = "k80a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("username", sa.String(length=64), nullable=True),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_username", table_name="users")
    op.drop_column("users", "username")
