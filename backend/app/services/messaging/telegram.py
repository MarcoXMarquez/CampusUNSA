"""Answer student task queries from an authenticated Telegram update."""

from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field
from redis import Redis
from sqlalchemy.orm import Session

from app.models.user import User
from app.services.messaging.otp_service import OTPService, OtpError
from app.services.messaging.task_conversation import NEW_TASK
from app.services.messaging.task_text import TASK_HELP, TASK_LIST_COMMANDS, format_pending_tasks, pending_tasks


class TelegramChat(BaseModel):
    id: int
    type: str


class TelegramMessage(BaseModel):
    chat: TelegramChat
    text: str | None = Field(default=None, max_length=4096)


class TelegramUpdate(BaseModel):
    update_id: int = Field(ge=0)
    message: TelegramMessage | None = None


TELEGRAM_TASK_MENU = {
    "keyboard": [["Pendientes", "Hoy", "Esta semana"], ["Agregar tarea", "Ver detalle"]],
    "resize_keyboard": True,
    "is_persistent": True,
}


class TelegramReply(BaseModel):
    method: Literal["sendMessage"] = "sendMessage"
    chat_id: int
    text: str
    reply_markup: dict[str, list[list[str]] | bool] = Field(default_factory=lambda: TELEGRAM_TASK_MENU)


class QueuedTelegramTask(BaseModel):
    update_id: int = Field(ge=0)
    chat_id: int = Field(gt=0)
    text: str = Field(min_length=1, max_length=4096)
    received_at: AwareDatetime


def get_telegram_task(update: TelegramUpdate, received_at: datetime) -> QueuedTelegramTask | None:
    message = update.message
    if message is None or message.chat.type != "private" or message.chat.id <= 0:
        return None
    text = (message.text or "").strip()
    if not text or text.isdecimal():
        return None
    parts = text.split(maxsplit=1)
    command = parts[0].split("@", 1)[0].casefold()
    if command.startswith("/"):
        queued_commands = NEW_TASK | {"/save", "/hoy", "/semana", "/detalle", "/confirmar", "/cancelar"}
        if command not in queued_commands:
            return None
        text = " ".join((command, *parts[1:]))
    normalized = " ".join(text.casefold().split())
    if normalized in TASK_LIST_COMMANDS or normalized in {"hola", "ayuda"}:
        return None
    return QueuedTelegramTask(
        update_id=update.update_id, chat_id=message.chat.id, text=text, received_at=received_at,
    )


def build_telegram_reply(update: TelegramUpdate, db: Session, redis: Redis) -> TelegramReply | None:
    message = update.message
    if not message or message.chat.type != "private" or message.chat.id <= 0 or not message.text:
        return None
    parts = message.text.strip().split(maxsplit=1)
    if not parts:
        return None
    command = parts[0].split("@", 1)[0].casefold()
    chat_id = message.chat.id

    if command == "/start" and len(parts) == 2:
        try:
            OTPService.verify_inbound_channel_otp(
                db, redis, channel="telegram", identifier=str(chat_id), submitted_code=parts[1],
            )
        except OtpError:
            text = "El código es inválido o venció. Genera uno nuevo en CampusUNSA."
        else:
            text = "Telegram vinculado a CampusUNSA. " + TASK_HELP
        return TelegramReply(chat_id=chat_id, text=text)

    normalized = " ".join(message.text.casefold().split())
    if command not in TASK_LIST_COMMANDS and normalized not in TASK_LIST_COMMANDS:
        return TelegramReply(chat_id=chat_id, text=TASK_HELP)
    student = db.query(User).filter(
        User.telegram_chat_id == str(chat_id), User.is_active.is_(True), User.role == "student",
    ).first()
    if student is None:
        return TelegramReply(chat_id=chat_id, text="Vincula Telegram en CampusUNSA para consultar tus tareas.")

    return TelegramReply(chat_id=chat_id, text=format_pending_tasks(pending_tasks(db, student.id)))
