from typing import Any, List, Literal, Union
from urllib.parse import urlparse
from pydantic import ConfigDict, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings


_INSECURE_SECRET_KEYS = frozenset(
    {
        "",
        "temporary_development_secret_key_change_in_production",
        "fallback_campusunsa_secret_key",
        "isolated_performance_only_not_a_production_secret",
    }
)
_INSECURE_ENCRYPTION_KEYS = frozenset(
    {
        "",
        "temporary_development_encryption_key_change_in_production",
        "fallback_campusunsa_secret_key",
    }
)


class Settings(BaseSettings):
    PROJECT_NAME: str = "CampusUNSA Core API"
    ENVIRONMENT: str = "development"
    RUNTIME_MODE: Literal["server", "serverless"] = "server"
    DEBUG: bool = False
    API_V1_STR: str = "/api/v1"

    # Security
    SECRET_KEY: str = "temporary_development_secret_key_change_in_production"
    ENCRYPTION_KEY: str = "temporary_development_encryption_key_change_in_production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    INSTITUTIONAL_DOMAIN: str = "unsa.edu.pe"
    ALLOW_UNVERIFIED_PASSWORD_SIGNUP: bool = False

    # Request admission & I/O timeouts
    MAX_INFLIGHT_REQUESTS: int = 16
    CAPACITY_ACQUIRE_TIMEOUT_SECONDS: float = 10.0
    BODY_READ_TIMEOUT_SECONDS: float = 15.0
    REDIS_SOCKET_TIMEOUT_SECONDS: float = 5.0
    WEBHOOK_QUEUE_TIMEOUT_SECONDS: float = 0.35
    INTERNAL_CRON_SECRET: SecretStr = SecretStr("")
    INTERNAL_DISPATCH_MAX_ITEMS: int = Field(default=25, ge=1, le=200)
    INTERNAL_DISPATCH_TIME_BUDGET_SECONDS: float = Field(default=20.0, gt=0, le=55)
    ACADEMIC_SYNC_BATCH_SIZE: int = Field(default=10, ge=1, le=100)
    ACADEMIC_SYNC_INTERVAL_MINUTES: int = Field(default=30, ge=5, le=1440)
    ACADEMIC_SYNC_TIME_BUDGET_SECONDS: float = Field(default=40.0, gt=0, le=55)
    SERVERLESS_INLINE_TIMEOUT_SECONDS: float = Field(default=12.0, gt=0, le=30)
    MAX_PHOTO_UPLOAD_BYTES: int = Field(default=0, ge=0, le=4 * 1024 * 1024)
    MAX_REGULATION_PDF_BYTES: int = Field(default=0, ge=0, le=8 * 1024 * 1024)

    # Academic term & Moodle DUTIC base URL
    DUTIC_BASE_URL: str = "https://aulavirtual.unsa.edu.pe/2026B"
    ACADEMIC_TERM: str = "2026B"
    DUTIC_ICAL_PROXY_URL: str = ""
    DUTIC_ICAL_PROXY_SECRET: SecretStr = SecretStr("")
    MAX_ICAL_UPLOAD_BYTES: int = Field(default=2 * 1024 * 1024, ge=1024, le=5 * 1024 * 1024)

    # Google OAuth & Classroom Integration
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:9000/api/v1/auth/google/callback"

    # US-10: optional structured extraction; disabled mode uses the local fallback.
    TASK_PARSER_PROVIDER: Literal["disabled", "ollama", "gemini"] = "disabled"
    TASK_PARSER_MODEL: str = ""
    TASK_PARSER_TIMEOUT_SECONDS: float = Field(default=30, gt=0, le=60)
    OLLAMA_BASE_URL: str = "http://ollama:11434"
    GEMINI_API_KEY: SecretStr = SecretStr("")

    # Official regulations hybrid RAG (PostgreSQL FTS + optional pgvector + Gemini Flash / RulesOnly)
    REGULATIONS_PROVIDER: Literal["rules_only", "gemini", "ollama"] = "rules_only"
    REGULATIONS_GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    REGULATIONS_CACHE_TTL_SECONDS: int = Field(default=21600, ge=0, le=86400)
    REGULATIONS_MAX_CHUNKS: int = Field(default=3, ge=1, le=5)
    REGULATIONS_CHUNK_MAX_CHARS: int = Field(default=750, ge=250, le=1200)
    REGULATIONS_TIMEOUT_SECONDS: float = Field(default=8.0, gt=0, le=30)
    REGULATIONS_EMBEDDING_MODEL: str = ""
    REGULATIONS_ANSWER_MODEL: str = ""

    # Messaging Gateways & Omnichannel OTP Binding (US-08 / REQ-16 / REQ-36)
    OTP_TTL_SECONDS: int = 300
    OTP_MAX_ATTEMPTS: int = 3
    OTP_GENERATION_RATE_LIMIT: int = 5
    OTP_GENERATION_WINDOW_SECONDS: int = 600
    WHATSAPP_BOT_NUMBER: str = ""
    WHATSAPP_PROVIDER: Literal["evolution", "cloud"] = "evolution"
    WHATSAPP_CLOUD_PHONE_ID: str = Field(default="", pattern=r"^[0-9]*$")
    WHATSAPP_CLOUD_API_VERSION: str = Field(default="", pattern=r"^(v[0-9]+\.[0-9]+)?$")
    WHATSAPP_CLOUD_ACCESS_TOKEN: SecretStr = SecretStr("")
    WHATSAPP_CLOUD_APP_SECRET: SecretStr = SecretStr("")
    WHATSAPP_CLOUD_VERIFY_TOKEN: SecretStr = SecretStr("")
    WHATSAPP_CLOUD_REMINDER_TEMPLATE: str = Field(default="", pattern=r"^[a-z0-9_]*$")
    WHATSAPP_CLOUD_TEMPLATE_LANGUAGE: str = "es"
    WHATSAPP_TASK_WORKER_ENABLED: bool = True
    EVOLUTION_API_URL: str = "http://evolution-api:8080"
    EVOLUTION_INSTANCE_NAME: str = "campusunsa"
    EVOLUTION_API_KEY: SecretStr = SecretStr("")
    EVOLUTION_WEBHOOK_API_KEY: SecretStr = SecretStr("")
    TELEGRAM_BOT_USERNAME: str = ""
    TASK_REMINDERS_ENABLED: bool = True
    TELEGRAM_BOT_TOKEN: SecretStr = SecretStr("")
    TELEGRAM_WEBHOOK_SECRET: SecretStr = SecretStr("")
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: SecretStr = SecretStr("")
    VAPID_SUBJECT: str = "mailto:soporte@campusunsa.edu.pe"

    # Lost and found media
    LOST_FOUND_STORAGE_URL: str = ""
    LOST_FOUND_STORAGE_BUCKET: str = Field(default="lost-found", pattern=r"^[a-z0-9][a-z0-9-]{0,62}$")
    LOST_FOUND_STORAGE_SERVICE_KEY: SecretStr = SecretStr("")
    LOST_FOUND_MEDIA_DIR: str = ""

    # CORS
    BACKEND_CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("BACKEND_CORS_ORIGINS", mode="after")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> List[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                import json
                return [str(item) for item in json.loads(stripped)]
            return [item.strip() for item in stripped.split(",") if item.strip()]
        return list(value)

    # Database
    POSTGRES_SERVER: str = "postgres"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres_dev_password"
    POSTGRES_DB: str = "campusunsa"
    DATABASE_URL: str = ""

    # Redis Cache & Queues
    REDIS_HOST: str = "redis"
    REDIS_PORT: int = 6379
    REDIS_URL: str = ""

    @model_validator(mode="after")
    def validate_and_resolve_urls(self) -> "Settings":
        explicit_db_url = self.DATABASE_URL.strip()
        if explicit_db_url:
            if explicit_db_url.startswith("postgres://"):
                explicit_db_url = "postgresql://" + explicit_db_url.removeprefix("postgres://")
            self.DATABASE_URL = explicit_db_url
        else:
            self.DATABASE_URL = (
                f"postgresql://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
                f"@{self.POSTGRES_SERVER}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
            )

        explicit_redis_url = self.REDIS_URL.strip()
        if explicit_redis_url:
            self.REDIS_URL = explicit_redis_url
        else:
            self.REDIS_URL = f"redis://{self.REDIS_HOST}:{self.REDIS_PORT}/0"

        env = self.ENVIRONMENT.strip().lower()
        if env not in {"development", "testing", "performance"}:
            secret = self.SECRET_KEY.strip()
            encryption = self.ENCRYPTION_KEY.strip()
            if self.DEBUG:
                raise ValueError("DEBUG must be False in non-development environments")
            if len(secret) < 32 or secret in _INSECURE_SECRET_KEYS:
                raise ValueError("SECRET_KEY must be set to a strong non-default value in non-development environments")
            if encryption in _INSECURE_ENCRYPTION_KEYS:
                raise ValueError("ENCRYPTION_KEY must be set to a strong non-default value in non-development environments")
            if encryption == secret:
                raise ValueError("ENCRYPTION_KEY must be distinct from SECRET_KEY in non-development environments")
            if explicit_db_url:
                parsed_pw = urlparse(self.DATABASE_URL).password or ""
                if not parsed_pw or parsed_pw == "postgres_dev_password":
                    raise ValueError("POSTGRES_PASSWORD must be changed from the development default in non-development environments")
            elif self.POSTGRES_PASSWORD == "postgres_dev_password":
                raise ValueError("POSTGRES_PASSWORD must be changed from the development default in non-development environments")
            if self.is_serverless:
                cron_secret = self.INTERNAL_CRON_SECRET.get_secret_value().strip()
                if len(cron_secret) < 32:
                    raise ValueError(
                        "INTERNAL_CRON_SECRET must be at least 32 characters in serverless non-development environments"
                    )
        return self

    @property
    def is_serverless(self) -> bool:
        return self.RUNTIME_MODE == "serverless"

    @property
    def effective_max_photo_bytes(self) -> int:
        if self.MAX_PHOTO_UPLOAD_BYTES > 0:
            return self.MAX_PHOTO_UPLOAD_BYTES
        return 3 * 1024 * 1024 if self.is_serverless else 4 * 1024 * 1024

    @property
    def effective_max_photo_base64_bytes(self) -> int:
        return ((self.effective_max_photo_bytes + 2) // 3) * 4

    @property
    def effective_max_pdf_bytes(self) -> int:
        if self.MAX_REGULATION_PDF_BYTES > 0:
            return self.MAX_REGULATION_PDF_BYTES
        return 4 * 1024 * 1024 if self.is_serverless else 8 * 1024 * 1024

    model_config = ConfigDict(
        case_sensitive=True,
        env_file=".env",
        extra="ignore",
    )


settings = Settings()
