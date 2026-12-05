import redis
from redis.asyncio import Redis as AsyncRedis

from app.core.config import Settings, settings

redis_client = redis.Redis.from_url(
    settings.REDIS_URL,
    decode_responses=True,
    socket_connect_timeout=settings.REDIS_SOCKET_TIMEOUT_SECONDS,
    socket_timeout=settings.REDIS_SOCKET_TIMEOUT_SECONDS,
    health_check_interval=30,
    retry_on_timeout=True,
)


def create_async_redis(app_settings: Settings = settings) -> AsyncRedis:
    """Create an async Redis client bound to the caller's active event loop."""
    return AsyncRedis.from_url(
        app_settings.REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=app_settings.REDIS_SOCKET_TIMEOUT_SECONDS,
        socket_timeout=app_settings.REDIS_SOCKET_TIMEOUT_SECONDS,
        health_check_interval=30,
        retry_on_timeout=True,
    )


def get_redis():
    """Dependency that provides the global Redis client."""
    return redis_client
