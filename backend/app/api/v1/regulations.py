"""Institutional queries and protected publication of official PDFs with 5-layer hybrid RAG."""

import asyncio
from contextlib import contextmanager
from collections.abc import Iterator
from hashlib import sha256
from threading import BoundedSemaphore
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, Query
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import has_role
from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis
from app.core.security import validate_institutional_email
from app.models.regulations import OfficialRegulation, RegulationArticle
from app.models.user import User
from app.schemas.regulations import (
    Category,
    RegulationAnswer,
    RegulationDocument,
    RegulationQuestion,
    RegulationStatusUpdate,
    RegulationUpload,
)
from app.services.regulations import (
    MIN_SIMILARITY,
    Evidence,
    InvalidRegulation,
    OllamaRegulations,
    RegulationProviderUnavailable,
    no_evidence,
    parse_regulation_pdf,
)
from app.services.regulations_llm import (
    GeminiRegulationsProvider,
    RegulationsProvider,
    RulesOnlyRegulationsProvider,
)
from app.services.regulations_retrieval import (
    MIN_FTS_SCORE,
    build_answered_response,
    build_compact_context,
    lookup_exact_reference,
    merge_hybrid_evidence,
    retrieve_fts_evidence,
    retrieve_vector_evidence,
    try_deterministic_selection,
)
from app.services.regulations_router import (
    RegulationCache,
    detect_fast_path,
    extract_exact_reference,
)

router = APIRouter()
Database = Annotated[Session, Depends(get_db)]
Viewer = Annotated[User, Depends(has_role(["student", "secretary", "admin"]))]
Publisher = Annotated[User, Depends(has_role(["secretary", "admin"]))]


def get_regulation_models() -> RegulationsProvider:
    gemini_key = settings.GEMINI_API_KEY.get_secret_value().strip()
    if settings.REGULATIONS_PROVIDER == "gemini" and gemini_key:
        return GeminiRegulationsProvider(
            api_key=gemini_key,
            model=settings.REGULATIONS_GEMINI_MODEL,
            timeout_seconds=settings.REGULATIONS_TIMEOUT_SECONDS,
        )
    if settings.REGULATIONS_PROVIDER == "ollama" or (
        settings.REGULATIONS_EMBEDDING_MODEL.strip() and settings.REGULATIONS_ANSWER_MODEL.strip()
    ):
        return OllamaRegulations(
            settings.OLLAMA_BASE_URL,
            settings.REGULATIONS_EMBEDDING_MODEL,
            settings.REGULATIONS_ANSWER_MODEL,
        )
    return RulesOnlyRegulationsProvider()


Models = Annotated[RegulationsProvider, Depends(get_regulation_models)]
inference_slots = BoundedSemaphore(2)


@contextmanager
def reserve_inference() -> Iterator[None]:
    # Keep model calls from filling the app's shared request capacity.
    if not inference_slots.acquire(blocking=False):
        raise HTTPException(503, detail="Regulation processing is busy")
    try:
        yield
    finally:
        inference_slots.release()


def _cache_and_return(cache: RegulationCache, question: str, answer: RegulationAnswer) -> RegulationAnswer:
    cache.set(question, answer)
    return answer


@router.post("/query", response_model=RegulationAnswer)
def query_regulations(
    payload: RegulationQuestion,
    db: Database,
    user: Viewer,
    models: Models,
    response: Response,
    redis_client: Any = Depends(get_redis),
) -> RegulationAnswer:
    validate_institutional_email(user.email)
    response.headers["Cache-Control"] = "private, no-store"

    # Layer 0a: Zero-token guardrails, greetings, and help fast-paths.
    fast_reply = detect_fast_path(payload.question)
    if fast_reply is not None:
        return fast_reply

    # A deployment without an active corpus can offer escalation without calling a model.
    active = db.scalar(select(OfficialRegulation.id).where(OfficialRegulation.active.is_(True)).limit(1))
    if not active:
        return no_evidence().model_copy(update={"source_path": "no_evidence"})

    # Layer 0b: Corpus-versioned Redis query cache.
    cache = RegulationCache(redis_client, ttl_seconds=settings.REGULATIONS_CACHE_TTL_SECONDS)
    cached_reply = cache.get(payload.question)
    if cached_reply is not None:
        return cached_reply

    # Layer 1: Exact article/resolution reference lookup (with short-history anaphora).
    exact_ref = extract_exact_reference(payload.question, payload.history)
    if exact_ref is not None:
        exact_matches = lookup_exact_reference(db, exact_ref)
        deterministic = try_deterministic_selection(exact_matches, exact_match=True)
        if deterministic is not None:
            return _cache_and_return(cache, payload.question, deterministic)

    # Layer 2: Local retrieval (PostgreSQL Spanish FTS + optional pgvector RRF).
    provider_name = getattr(models, "provider_name", "ollama")
    max_chunks = settings.REGULATIONS_MAX_CHUNKS
    db.rollback()
    try:
        fts_matches = retrieve_fts_evidence(db, payload.question, limit=max_chunks)
        vector_matches: list[Evidence] = []
        if provider_name == "ollama" and models.embedding_model:
            compatible = db.scalar(select(OfficialRegulation.id).where(
                OfficialRegulation.active.is_(True),
                OfficialRegulation.embedding_model == models.embedding_model,
            ).limit(1))
            if not compatible and not fts_matches:
                raise HTTPException(503, detail="The active corpus needs to be reindexed")
            if compatible:
                with reserve_inference():
                    vector, = models.embed([payload.question], "query")
                    vector_matches = retrieve_vector_evidence(
                        db, vector, models.embedding_model, limit=max_chunks,
                    )

        if provider_name == "ollama" and vector_matches:
            # Preserve strict vector similarity gate when Ollama embeddings are active.
            candidates = [
                match for match in vector_matches
                if match.score >= MIN_SIMILARITY
            ]
        else:
            candidates = merge_hybrid_evidence(
                fts_matches,
                vector_matches,
                limit=max_chunks,
                min_fts_score=MIN_FTS_SCORE,
                min_vector_score=MIN_SIMILARITY,
            )

        # Layer 3: Relevance gate + high-confidence deterministic FTS synthesis (0 tokens).
        if not candidates:
            db.rollback()
            return _cache_and_return(
                cache,
                payload.question,
                no_evidence().model_copy(update={"source_path": "no_evidence"}),
            )

        if provider_name != "ollama":
            deterministic = try_deterministic_selection(candidates, exact_match=False)
            if deterministic is not None:
                db.rollback()
                return _cache_and_return(cache, payload.question, deterministic)

        if provider_name == "rules_only":
            db.rollback()
            return _cache_and_return(
                cache,
                payload.question,
                build_answered_response(candidates[0], source_path="rules_fallback"),
            )

        # Layer 4: Compact LLM index selector with graceful RulesOnly fallback.
        compact_context = build_compact_context(
            payload.question,
            candidates,
            payload.history,
            max_chars=settings.REGULATIONS_CHUNK_MAX_CHARS,
        )
        with reserve_inference():
            selected = models.choose(compact_context)
        db.rollback()
        if (not isinstance(selected, int) or isinstance(selected, bool)) or not 1 <= selected <= len(candidates):
            return _cache_and_return(
                cache,
                payload.question,
                no_evidence().model_copy(update={"source_path": "no_evidence"}),
            )
        return _cache_and_return(
            cache,
            payload.question,
            build_answered_response(candidates[selected - 1], source_path="hybrid_llm"),
        )
    except RegulationProviderUnavailable as exc:
        db.rollback()
        if provider_name == "ollama":
            raise HTTPException(503, detail="The regulation models are unavailable") from exc
        if fts_matches:
            qualified_fts = [m for m in fts_matches if m.score >= MIN_FTS_SCORE]
            if qualified_fts:
                return build_answered_response(qualified_fts[0], source_path="rules_fallback")
        return no_evidence().model_copy(update={"source_path": "rules_fallback"})


@router.get("/documents", response_model=list[RegulationDocument])
def list_regulations(
    db: Database, user: Publisher, response: Response,
    offset: Annotated[int, Query(ge=0, le=10000)] = 0,
) -> list[OfficialRegulation]:
    validate_institutional_email(user.email)
    response.headers["Cache-Control"] = "private, no-store"
    return list(db.scalars(
        select(OfficialRegulation).order_by(OfficialRegulation.created_at.desc(), OfficialRegulation.id)
        .offset(offset).limit(20)
    ))


@router.post(
    "/documents", response_model=RegulationDocument, status_code=201,
    openapi_extra={"requestBody": {"required": True, "content": {
        "application/pdf": {"schema": {"type": "string", "format": "binary"}},
    }}},
)
async def publish_regulation(
    request: Request, db: Database, user: Publisher, models: Models,
    title: Annotated[str, Query(min_length=5, max_length=180)],
    resolution: Annotated[str, Query(max_length=11)],
    category: Category,
    source_url: Annotated[str, Query(max_length=1000)],
    redis_client: Any = Depends(get_redis),
) -> RegulationDocument:
    validate_institutional_email(user.email)
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/pdf":
        raise HTTPException(415, detail="Expected application/pdf")
    try:
        metadata = RegulationUpload(title=title, resolution=resolution, category=category, source_url=source_url)
    except ValidationError as exc:
        raise HTTPException(422, detail="Invalid publication metadata") from exc
    body = bytearray()
    max_pdf_bytes = settings.effective_max_pdf_bytes
    try:
        async with asyncio.timeout(settings.BODY_READ_TIMEOUT_SECONDS):
            async for chunk in request.stream():
                if len(body) + len(chunk) > max_pdf_bytes:
                    raise HTTPException(413, detail="The PDF exceeds the upload limit")
                body.extend(chunk)
    except TimeoutError as exc:
        raise HTTPException(408, detail="Request body read timed out") from exc
    result = await run_in_threadpool(index_regulation, db, user.id, metadata, bytes(body), models)
    RegulationCache(redis_client).bump_corpus_version()
    return result


def index_regulation(
    db: Session, actor: UUID, metadata: RegulationUpload, data: bytes, models: RegulationsProvider,
) -> RegulationDocument:
    # Canonicalize zero-padded IDs so repeated publication targets the same resolution.
    number, year = metadata.resolution.split("-")
    metadata.resolution = f"{int(number):04d}-{year}"
    checksum = sha256(data).hexdigest()
    try:
        page_count, articles = parse_regulation_pdf(
            data, metadata.resolution, max_bytes=settings.effective_max_pdf_bytes,
        )
    except InvalidRegulation as exc:
        raise HTTPException(422, detail=str(exc)) from exc

    target_embedding_model = models.embedding_model.strip() or "fts-only"
    existing = db.scalar(select(OfficialRegulation).where(OfficialRegulation.resolution == metadata.resolution))
    if existing:
        current = RegulationDocument.model_validate(existing)
        if existing.checksum != checksum or current.model_dump(include=set(type(metadata).model_fields)) != metadata.model_dump():
            raise HTTPException(409, detail="This resolution already has different publication metadata or content")
        if existing.embedding_model == target_embedding_model:
            return current

    embeddings: list[list[float] | None]
    if models.embedding_model.strip():
        try:
            with reserve_inference():
                embeddings = list(models.embed(
                    [f"{metadata.title}\n{article.content}" for article in articles],
                    "document",
                ))
        except RegulationProviderUnavailable as exc:
            raise HTTPException(503, detail="The embedding model is unavailable") from exc
    else:
        embeddings = [None] * len(articles)

    doc = existing or OfficialRegulation(
        **metadata.model_dump(), checksum=checksum, published_by=actor,
        active=False, page_count=page_count, article_count=len({article.number for article in articles}),
    )
    try:
        if existing:
            # Serialize a rebuild with retirement and any concurrent rebuild.
            db.refresh(doc, with_for_update=True)
            if doc.embedding_model == target_embedding_model:
                return RegulationDocument.model_validate(doc)
            doc.embedding_model = target_embedding_model
            db.query(RegulationArticle).filter_by(regulation_id=doc.id).delete(synchronize_session=False)
        else:
            doc.embedding_model = target_embedding_model
            db.add(doc)
            db.flush()
        db.add_all([
            RegulationArticle(
                regulation_id=doc.id,
                ordinal=article.ordinal,
                number=article.number,
                page=article.page,
                content=article.content,
                embedding=embedding,
                search_vector=(
                    func.setweight(func.to_tsvector("spanish", article.number), "A")
                    .op("||")(func.setweight(func.to_tsvector("spanish", article.content), "B"))
                ),
            )
            for article, embedding in zip(articles, embeddings, strict=True)
        ])
        result = RegulationDocument.model_validate(doc)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, detail="This resolution was changed by another request. Retry.") from exc
    return result


@router.patch("/documents/{publication_id}", response_model=RegulationDocument)
def set_regulation_status(
    publication_id: UUID,
    payload: RegulationStatusUpdate,
    db: Database,
    user: Publisher,
    redis_client: Any = Depends(get_redis),
) -> RegulationDocument:
    validate_institutional_email(user.email)
    document = db.scalar(select(OfficialRegulation).where(OfficialRegulation.id == publication_id).with_for_update())
    if document is None:
        raise HTTPException(404, detail="Regulation not found")
    document.active = payload.active
    result = RegulationDocument.model_validate(document)
    db.commit()
    RegulationCache(redis_client).bump_corpus_version()
    return result
