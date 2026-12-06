"""Add PostgreSQL FTS search_vector GIN index and nullable embeddings for hybrid regulation RAG."""

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import VECTOR
from sqlalchemy.dialects import postgresql

revision = "k87a2b3c4d5e"
down_revision = "k86a2b3c4d5e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "regulation_articles",
        "embedding",
        existing_type=VECTOR(768),
        nullable=True,
    )
    op.add_column(
        "regulation_articles",
        sa.Column("search_vector", postgresql.TSVECTOR(), nullable=True),
    )
    op.execute(
        "UPDATE regulation_articles SET search_vector = "
        "setweight(to_tsvector('spanish', coalesce(number, '')), 'A') || "
        "setweight(to_tsvector('spanish', coalesce(content, '')), 'B')"
    )
    op.create_index(
        "ix_regulation_articles_search_vector",
        "regulation_articles",
        ["search_vector"],
        unique=False,
        postgresql_using="gin",
    )


def downgrade() -> None:
    op.drop_index("ix_regulation_articles_search_vector", table_name="regulation_articles")
    op.drop_column("regulation_articles", "search_vector")
    op.alter_column(
        "regulation_articles",
        "embedding",
        existing_type=VECTOR(768),
        nullable=False,
    )
