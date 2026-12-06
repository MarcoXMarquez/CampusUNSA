"""Layer 0 and Layer 1 deterministic routing, guardrails, exact reference extraction, and Redis caching."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from hashlib import sha256
from typing import Any

from pydantic import ValidationError
from redis.exceptions import RedisError

from app.schemas.regulations import RegulationAnswer, RegulationHistoryTurn

_CORPUS_VERSION_KEY = "hugo:rag:corpus_version"
_CACHE_KEY_PREFIX = "hugo:rag:v1"

_GREETING_PATTERN = re.compile(
    r"^(?=.*\b(?:hola|buenos?\s+dias|buenas?\s+tardes|buenas?\s+noches|que\s+tal|saludos|hey)\b)"
    r"(?:(?:hola|buenos?\s+dias|buenas?\s+tardes|buenas?\s+noches|que\s+tal|saludos|hey|"
    r"hugo|bot|asistente)\s*)+$",
    re.IGNORECASE,
)
_THANKS_PATTERN = re.compile(
    r"^(?:muchas\s+)?(?:gracias|ok|vale|entendido|listo|perfecto|genial)"
    r"(?:\s+(?:hugo|bot|asistente))?$",
    re.IGNORECASE,
)
_HELP_PATTERN = re.compile(
    r"^(?:ayuda|help|menu|que\s+puedes\s+hacer|como\s+funciona(?:s)?)$",
    re.IGNORECASE,
)
_INJECTION_OR_FABRICATION_PATTERN = re.compile(
    r"\b(?:ignora\s+(?:las?\s+instrucciones|el\s+contexto)|inventa\s+(?:una?\s+)?resolucion|"
    r"system\s+prompt|jailbreak|actua\s+como)\b",
    re.IGNORECASE,
)
_ARTICLE_REF_PATTERN = re.compile(
    r"\bart(?:iculo|\.)?\s*(?:n[.o ]*)?(\d{1,4}(?:-[a-z])?)\b",
    re.IGNORECASE,
)
_RESOLUTION_REF_PATTERN = re.compile(r"\b(\d{1,6})-(20\d{2})\b")

_GREETING_REPLY = (
    "Hola. Puedo ayudarte a consultar reglamentos oficiales de la UNSA, requisitos de tramites "
    "y articulos especificos. Escribe tu consulta o indica un numero de articulo o resolucion."
)
_THANKS_REPLY = (
    "De nada. Si necesitas revisar otro articulo, tramite o fecha academica, escribeme por aqui."
)
_HELP_REPLY = (
    "Puedo buscar articulos y resoluciones oficiales de la UNSA (por ejemplo: 'Que dice el "
    "articulo 14 de la resolucion 0127-2020?'), guiarte en tramites frecuentes o derivar tu "
    "caso a Secretaria."
)


@dataclass(frozen=True)
class ExactReference:
    resolution: str | None = None
    article: str | None = None


def normalize_query(text: str) -> str:
    """Lowercase, strip accents and punctuation, and collapse whitespace."""
    decomposed = unicodedata.normalize("NFD", text or "")
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    cleaned = re.sub(r"[¿?¡!.,;:()\"'«»]", " ", stripped.lower())
    return " ".join(cleaned.split())


def detect_fast_path(question: str) -> RegulationAnswer | None:
    """Resolve greetings, help, and adversarial prompt injections in 0 tokens."""
    normalized = normalize_query(question)
    if not normalized:
        return None
    if _INJECTION_OR_FABRICATION_PATTERN.search(normalized):
        return RegulationAnswer(
            status="not_found",
            message="No official resolution found in the knowledge base",
            offer_ticket=True,
            source_path="fast_path",
        )
    if _GREETING_PATTERN.match(normalized):
        return RegulationAnswer(
            status="answered",
            answer=_GREETING_REPLY,
            source_path="fast_path",
        )
    if _THANKS_PATTERN.match(normalized):
        return RegulationAnswer(
            status="answered",
            answer=_THANKS_REPLY,
            source_path="fast_path",
        )
    if _HELP_PATTERN.match(normalized):
        return RegulationAnswer(
            status="answered",
            answer=_HELP_REPLY,
            source_path="fast_path",
        )
    return None


def _canonical_resolution(match: re.Match[str]) -> str:
    return f"{int(match.group(1)):04d}-{match.group(2)}"


def extract_exact_reference(
    question: str,
    history: Sequence[RegulationHistoryTurn] = (),
) -> ExactReference | None:
    """Extract article or resolution IDs from the question or recent 2-4 turns."""
    normalized = normalize_query(question)
    article_match = _ARTICLE_REF_PATTERN.search(normalized)
    resolution_match = _RESOLUTION_REF_PATTERN.search(normalized)

    article = article_match.group(1).upper() if article_match else None
    resolution = _canonical_resolution(resolution_match) if resolution_match else None

    if article is not None and resolution is None and history:
        for turn in reversed(history[-4:]):
            hist_res = _RESOLUTION_REF_PATTERN.search(normalize_query(turn.text))
            if hist_res:
                resolution = _canonical_resolution(hist_res)
                break

    if article is None and resolution is None:
        return None
    return ExactReference(resolution=resolution, article=article)


class RegulationCache:
    """Fail-open Redis query cache keyed by corpus version and normalized query."""

    def __init__(self, redis_client: Any, ttl_seconds: int = 21600) -> None:
        self.redis = redis_client
        self.ttl_seconds = ttl_seconds

    def get_corpus_version(self) -> str:
        if self.redis is None:
            return "0"
        try:
            raw = self.redis.get(_CORPUS_VERSION_KEY)
            if isinstance(raw, bytes):
                return raw.decode("utf-8")
            return str(raw or "0")
        except RedisError:
            return "0"

    def bump_corpus_version(self) -> None:
        if self.redis is None:
            return
        try:
            self.redis.incr(_CORPUS_VERSION_KEY)
        except RedisError:
            return

    def _cache_key(self, question: str) -> str:
        version = self.get_corpus_version()
        digest = sha256(normalize_query(question).encode("utf-8")).hexdigest()
        return f"{_CACHE_KEY_PREFIX}:{version}:{digest}"

    def get(self, question: str) -> RegulationAnswer | None:
        if self.redis is None or self.ttl_seconds <= 0:
            return None
        try:
            raw = self.redis.get(self._cache_key(question))
            if not raw:
                return None
            if isinstance(raw, bytes):
                raw = raw.decode("utf-8")
            answer = RegulationAnswer.model_validate_json(raw)
            return answer.model_copy(update={"cached": True, "source_path": "cache"})
        except (RedisError, ValidationError, ValueError):
            return None

    def set(self, question: str, answer: RegulationAnswer) -> None:
        if self.redis is None or self.ttl_seconds <= 0:
            return
        try:
            payload = answer.model_copy(update={"cached": False}).model_dump_json()
            self.redis.set(self._cache_key(question), payload, ex=self.ttl_seconds)
        except RedisError:
            return
