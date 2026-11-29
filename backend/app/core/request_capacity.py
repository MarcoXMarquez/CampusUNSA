"""Queue HTTP work asynchronously before synchronous SQLAlchemy dependencies."""

import asyncio
import json

from starlette.types import ASGIApp, Receive, Scope, Send

DEFAULT_EXEMPT_PATHS = frozenset(
    {
        "/",
        "/api/v1/health",
        "/docs",
        "/openapi.json",
        "/api/v1/openapi.json",
    }
)


class RequestCapacityMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        max_inflight: int = 16,
        acquire_timeout: float | None = 10.0,
        exempt_paths: frozenset[str] | set[str] | None = None,
    ) -> None:
        if max_inflight < 1:
            raise ValueError("Request capacity must be positive")
        self.app = app
        # Leave headroom below the DB connection pool while avoiding unbounded queueing.
        self.capacity = asyncio.Semaphore(max_inflight)
        self.acquire_timeout = acquire_timeout
        self.exempt_paths = (
            DEFAULT_EXEMPT_PATHS if exempt_paths is None else frozenset(exempt_paths)
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("path") in self.exempt_paths:
            await self.app(scope, receive, send)
            return

        if self.acquire_timeout is not None:
            try:
                await asyncio.wait_for(self.capacity.acquire(), timeout=self.acquire_timeout)
            except TimeoutError:
                body = json.dumps(
                    {
                        "detail": {
                            "code": "SERVER_BUSY",
                            "message": "Server is temporarily at capacity; please retry.",
                        }
                    }
                ).encode("utf-8")
                await send(
                    {
                        "type": "http.response.start",
                        "status": 503,
                        "headers": [
                            (b"content-type", b"application/json"),
                            (b"retry-after", b"1"),
                            (b"content-length", str(len(body)).encode("ascii")),
                        ],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
        else:
            await self.capacity.acquire()

        try:
            await self.app(scope, receive, send)
        finally:
            self.capacity.release()
