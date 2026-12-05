"""Track last successful Moodle iCal synchronization timestamp per user."""

import sqlalchemy as sa
from alembic import op

revision = "k83a2b3c4d5e"
down_revision = "k82a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("last_moodle_sync_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "last_moodle_sync_at")
