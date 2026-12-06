import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING, List, Optional

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.classroom import (
        ClassroomAssignment,
        UserCourseEnrollment,
        UserExternalCourse,
    )


class User(Base):
    """
    Core User entity for CampusUNSA.
    Stores authentication identity, institutional email, assigned role, and phone binding.
    """
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("calendar_feed_hash", name="uq_users_calendar_feed_hash"),
        UniqueConstraint("whatsapp_lid", name="uq_users_whatsapp_lid"),
    )

    calendar_feed_hash: Mapped[Optional[str]] = mapped_column(String(64))
    calendar_feed_start: Mapped[Optional[date]] = mapped_column(Date)
    calendar_feed_end: Mapped[Optional[date]] = mapped_column(Date)

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
        index=True,
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False,
    )
    username: Mapped[Optional[str]] = mapped_column(
        String(64),
        unique=True,
        index=True,
        nullable=True,
        default=None,
    )
    cui: Mapped[Optional[str]] = mapped_column(
        String(20),
        unique=True,
        nullable=True,
        index=True,
    )
    role: Mapped[str] = mapped_column(
        String(50),
        default="student",
        nullable=False,
    )
    phone_number: Mapped[Optional[str]] = mapped_column(
        String(30),
        unique=True,
        nullable=True,
    )
    whatsapp_lid: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    telegram_chat_id: Mapped[Optional[str]] = mapped_column(
        String(64),
        unique=True,
        nullable=True,
        default=None,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
    )
    email_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("false"),
        nullable=False,
    )
    push_remind_24h: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("true"),
        nullable=False,
    )
    push_remind_1h: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("true"),
        nullable=False,
    )
    push_remind_15m: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=text("true"),
        nullable=False,
    )
    password_hash: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
        default=None,
    )
    classroom_sync_status: Mapped[str] = mapped_column(
        String(50),
        default="NOT_SYNCED",
        nullable=False,
    )
    last_classroom_sync_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    google_refresh_token: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
        default=None,
    )
    google_classroom_connected_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )
    google_classroom_sync_status: Mapped[str] = mapped_column(
        String(50),
        default="NOT_CONNECTED",
        server_default="NOT_CONNECTED",
        nullable=False,
    )
    moodle_calendar_url: Mapped[Optional[str]] = mapped_column(
        String(1024),
        nullable=True,
        default=None,
    )
    moodle_calendar_connected_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )
    last_moodle_sync_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )
    moodle_calendar_sync_status: Mapped[str] = mapped_column(
        String(50),
        default="NOT_CONNECTED",
        server_default="NOT_CONNECTED",
        nullable=False,
    )
    inferred_curriculum_year: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
        default=None,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # 1-to-1 relationship with UserProfile
    profile: Mapped[Optional["UserProfile"]] = relationship(
        "UserProfile",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )

    # 1-to-many relationships for unified academic synchronization
    enrollments: Mapped[List["UserCourseEnrollment"]] = relationship(
        "UserCourseEnrollment",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    external_courses: Mapped[List["UserExternalCourse"]] = relationship(
        "UserExternalCourse",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    assignments: Mapped[List["ClassroomAssignment"]] = relationship(
        "ClassroomAssignment",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    @property
    def full_name(self) -> Optional[str]:
        return self.profile.full_name if self.profile else None

    @property
    def avatar_url(self) -> Optional[str]:
        return self.profile.avatar_url if self.profile else None

    @property
    def has_password(self) -> bool:
        return bool(self.password_hash)

    def __repr__(self) -> str:
        return f"<User(id={self.id}, email='{self.email}', role='{self.role}')>"


class UserProfile(Base):
    """
    Academic profile entity storing student identity, faculty, school, and campus.
    """
    __tablename__ = "user_profiles"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    full_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    faculty: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
    )
    school: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
    )
    campus: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True,
    )
    avatar_url: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
    )

    # Relationship back to User
    user: Mapped["User"] = relationship(
        "User",
        back_populates="profile",
    )

    def __repr__(self) -> str:
        return f"<UserProfile(user_id={self.user_id}, full_name='{self.full_name}')>"
