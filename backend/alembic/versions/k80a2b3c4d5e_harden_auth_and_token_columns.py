"""Harden user auth columns: widen google_refresh_token to Text and add email_verified."""

import sqlalchemy as sa
from alembic import op

revision = "k80a2b3c4d5e"
down_revision = "k79a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "users",
        "google_refresh_token",
        existing_type=sa.String(length=512),
        type_=sa.Text(),
        existing_nullable=True,
    )
    op.add_column(
        "users",
        sa.Column(
            "email_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "email_verified")
    op.alter_column(
        "users",
        "google_refresh_token",
        existing_type=sa.Text(),
        type_=sa.String(length=512),
        existing_nullable=True,
    )
