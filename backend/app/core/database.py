from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import Settings, settings


def build_engine(app_settings: Settings = settings) -> Engine:
    """Create a SQLAlchemy engine tuned for long-lived servers or stateless serverless workers."""
    if app_settings.is_serverless:
        connect_args = {"connect_timeout": 5} if app_settings.DATABASE_URL.startswith("postgresql") else {}
        return create_engine(
            app_settings.DATABASE_URL,
            poolclass=NullPool,
            connect_args=connect_args,
        )
    return create_engine(
        app_settings.DATABASE_URL,
        pool_pre_ping=(app_settings.ENVIRONMENT.strip().lower() != "performance"),
        pool_recycle=300,
        pool_size=15,
        max_overflow=5,
    )


engine = build_engine(settings)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """Dependency that yields a database session and ensures closure after request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
