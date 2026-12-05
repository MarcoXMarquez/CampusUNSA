"""Factory helpers for messaging provider gateways shared across server and serverless runtimes."""

from app.core.config import Settings, settings
from app.services.messaging.gateway import (
    EvolutionWhatsAppGateway,
    TelegramBotGateway,
    WhatsAppCloudGateway,
)

WhatsAppGateway = EvolutionWhatsAppGateway | WhatsAppCloudGateway


def build_whatsapp_gateway(app_settings: Settings = settings) -> WhatsAppGateway | None:
    """Return the active WhatsApp gateway when required provider credentials are configured."""
    if app_settings.WHATSAPP_PROVIDER == "evolution":
        evolution_key = app_settings.EVOLUTION_API_KEY.get_secret_value()
        if not evolution_key:
            return None
        return EvolutionWhatsAppGateway(
            base_url=app_settings.EVOLUTION_API_URL,
            instance_name=app_settings.EVOLUTION_INSTANCE_NAME,
            api_key=evolution_key,
        )

    if app_settings.WHATSAPP_PROVIDER == "cloud":
        cloud_token = app_settings.WHATSAPP_CLOUD_ACCESS_TOKEN.get_secret_value()
        if not (
            cloud_token
            and app_settings.WHATSAPP_CLOUD_PHONE_ID
            and app_settings.WHATSAPP_CLOUD_API_VERSION
        ):
            return None
        return WhatsAppCloudGateway(
            phone_id=app_settings.WHATSAPP_CLOUD_PHONE_ID,
            api_version=app_settings.WHATSAPP_CLOUD_API_VERSION,
            token=cloud_token,
            reminder_template=app_settings.WHATSAPP_CLOUD_REMINDER_TEMPLATE,
            language=app_settings.WHATSAPP_CLOUD_TEMPLATE_LANGUAGE,
        )

    return None


def is_whatsapp_task_ingress_configured(app_settings: Settings = settings) -> bool:
    """Return True when inbound WhatsApp webhook task processing is enabled and authenticated."""
    if not app_settings.WHATSAPP_TASK_WORKER_ENABLED:
        return False
    if app_settings.WHATSAPP_PROVIDER == "evolution":
        return bool(app_settings.EVOLUTION_WEBHOOK_API_KEY.get_secret_value())
    if app_settings.WHATSAPP_PROVIDER == "cloud":
        return bool(app_settings.WHATSAPP_CLOUD_APP_SECRET.get_secret_value())
    return False


def is_whatsapp_reminders_enabled(
    gateway: WhatsAppGateway | None,
    app_settings: Settings = settings,
) -> bool:
    """Return True when scheduled WhatsApp deadline reminders can be delivered."""
    if gateway is None or not app_settings.TASK_REMINDERS_ENABLED:
        return False
    if isinstance(gateway, WhatsAppCloudGateway):
        return bool(gateway.reminder_template)
    return True


def build_telegram_gateway(app_settings: Settings = settings) -> TelegramBotGateway | None:
    """Return the Telegram Bot gateway when both token and webhook secret are configured."""
    token = app_settings.TELEGRAM_BOT_TOKEN.get_secret_value()
    secret = app_settings.TELEGRAM_WEBHOOK_SECRET.get_secret_value()
    if not (token and secret):
        return None
    return TelegramBotGateway(bot_token=token)
