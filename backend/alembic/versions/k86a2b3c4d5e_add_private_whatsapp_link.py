"""Store a verified private WhatsApp chat identifier separately from a phone number."""

import sqlalchemy as sa
from alembic import op

revision = "k86a2b3c4d5e"
down_revision = "k85a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("whatsapp_lid", sa.String(24), nullable=True))
    op.create_unique_constraint("uq_users_whatsapp_lid", "users", ["whatsapp_lid"])


def downgrade() -> None:
    op.drop_constraint("uq_users_whatsapp_lid", "users", type_="unique")
    op.drop_column("users", "whatsapp_lid")
