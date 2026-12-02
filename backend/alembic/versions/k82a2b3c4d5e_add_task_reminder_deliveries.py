"""Track task reminders per deadline, delivery channel, and window."""

import sqlalchemy as sa
from alembic import op

revision = "k82a2b3c4d5e"
down_revision = "k81a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "task_reminder_deliveries",
        sa.Column("assignment_id", sa.Uuid(), sa.ForeignKey("classroom_assignments.id", ondelete="CASCADE"),
                  primary_key=True),
        sa.Column("due_date", sa.DateTime(timezone=True), primary_key=True),
        sa.Column("channel", sa.String(12), primary_key=True),
        sa.Column("minutes_before", sa.SmallInteger(), primary_key=True),
        sa.Column("attempts", sa.SmallInteger(), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
    )


def downgrade() -> None:
    op.drop_table("task_reminder_deliveries")
