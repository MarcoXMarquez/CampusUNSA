"""Record reminder delivery by assignment deadline, channel, and reminder window."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TaskReminderDelivery(Base):
    __tablename__ = "task_reminder_deliveries"

    assignment_id: Mapped[UUID] = mapped_column(
        ForeignKey("classroom_assignments.id", ondelete="CASCADE"), primary_key=True,
    )
    due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    channel: Mapped[str] = mapped_column(String(12), primary_key=True)
    minutes_before: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    attempts: Mapped[int] = mapped_column(SmallInteger, default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
