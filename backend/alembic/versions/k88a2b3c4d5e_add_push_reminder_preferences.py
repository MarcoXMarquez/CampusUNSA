"""Add per-user Web Push reminder window preferences to users."""

import sqlalchemy as sa
from alembic import op

revision = "k88a2b3c4d5e"
down_revision = "k87a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "push_remind_24h",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "push_remind_1h",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "push_remind_15m",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "push_remind_15m")
    op.drop_column("users", "push_remind_1h")
    op.drop_column("users", "push_remind_24h")
