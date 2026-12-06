"""Layer 2 and Layer 3 hybrid local retrieval, relevance gating, and compact prompt builder."""

from __future__ import annotations

import json
import re
from collections.abc import Sequence
from math import isfinite

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.regulations import OfficialRegulation, RegulationArticle
from app.schemas.regulations import RegulationAnswer, RegulationCitation, RegulationHistoryTurn
from app.services.regulations import Article, Evidence, angular_similarity
from app.services.regulations_router import ExactReference, normalize_query

MIN_FTS_SCORE = 0.25
HIGH_CONFIDENCE_FTS_SCORE = 0.85
HIGH_CONFIDENCE_MARGIN = 0.15

_STOPWORDS = frozenset({
    "de", "la", "el", "en", "y", "o", "a", "que", "es", "un", "una", "los", "las",
    "del", "al", "con", "por", "para", "sobre", "como", "cual", "cuando", "cuanto",
    "dice", "segun", "puedo", "puede", "se", "me", "mi", "su", "sus",
})


def _evidence_from_row(
    chunk: RegulationArticle, doc: OfficialRegulation, score: float,
) -> Evidence:
    return Evidence(
        article=Article(chunk.ordinal, chunk.number, chunk.page, chunk.content),
        title=doc.title,
        resolution=doc.resolution,
        source_url=doc.source_url,
        score=score,
    )


def _citation_from_evidence(match: Evidence) -> RegulationCitation:
    return RegulationCitation(
        title=match.title,
        resolution=match.resolution,
        article=match.article.number,
        page=match.article.page,
        source_url=match.source_url,
    )


def build_answered_response(
    match: Evidence,
    *,
    source_path: str,
) -> RegulationAnswer:
    return RegulationAnswer(
        status="answered",
        answer=match.article.content,
        citation=_citation_from_evidence(match),
        source_path=source_path,  # type: ignore[arg-type]
    )


def lookup_exact_reference(db: Session, ref: ExactReference) -> list[Evidence]:
    """Deterministic SQL lookup when the user names an article or resolution."""
    stmt = (
        select(RegulationArticle, OfficialRegulation)
        .join(OfficialRegulation, OfficialRegulation.id == RegulationArticle.regulation_id)
        .where(OfficialRegulation.active.is_(True))
    )
    if ref.resolution:
        stmt = stmt.where(OfficialRegulation.resolution == ref.resolution)
    if ref.article:
        stmt = stmt.where(func.upper(RegulationArticle.number) == ref.article.upper())
    rows = db.execute(stmt.order_by(RegulationArticle.ordinal).limit(3)).all()
    return [_evidence_from_row(chunk, doc, 1.0) for chunk, doc in rows]


def _lexical_overlap_score(query: str, title: str, content: str) -> float:
    tokens = [
        tok for tok in normalize_query(query).split()
        if len(tok) >= 3 and tok not in _STOPWORDS
    ]
    if not tokens:
        return 0.0
    haystack = normalize_query(f"{title} {content}")
    hits = sum(1 for tok in dict.fromkeys(tokens) if re.search(rf"\b{re.escape(tok)}", haystack))
    return hits / len(set(tokens))


def retrieve_fts_evidence(
    db: Session,
    question: str,
    *,
    limit: int = 3,
) -> list[Evidence]:
    """Run local PostgreSQL Spanish FTS (GIN) retrieval with deterministic SQLite fallback."""
    bind = db.get_bind()
    dialect_name = getattr(getattr(bind, "dialect", None), "name", "postgresql")
    cleaned = " ".join(normalize_query(question).split())
    if not cleaned:
        return []

    if dialect_name == "postgresql":
        tsquery = func.websearch_to_tsquery("spanish", cleaned)
        rank = func.ts_rank_cd(RegulationArticle.search_vector, tsquery)
        rows = db.execute(
            select(RegulationArticle, OfficialRegulation, rank.label("fts_rank"))
            .join(OfficialRegulation, OfficialRegulation.id == RegulationArticle.regulation_id)
            .where(
                OfficialRegulation.active.is_(True),
                RegulationArticle.search_vector.is_not(None),
                RegulationArticle.search_vector.op("@@")(tsquery),
            )
            .order_by(rank.desc(), RegulationArticle.id)
            .limit(max(limit * 2, 5))
        ).all()
        scored: list[Evidence] = []
        for chunk, doc, fts_rank in rows:
            lexical = _lexical_overlap_score(question, doc.title, chunk.content)
            raw_rank = float(fts_rank or 0.0)
            combined = min(1.0, max(lexical, raw_rank / (raw_rank + 0.25) if raw_rank > 0 else 0.0))
            scored.append(_evidence_from_row(chunk, doc, combined))
        scored.sort(key=lambda item: item.score, reverse=True)
        return scored[:limit]

    rows = db.execute(
        select(RegulationArticle, OfficialRegulation)
        .join(OfficialRegulation, OfficialRegulation.id == RegulationArticle.regulation_id)
        .where(OfficialRegulation.active.is_(True))
        .limit(200)
    ).all()
    scored = [
        _evidence_from_row(chunk, doc, _lexical_overlap_score(question, doc.title, chunk.content))
        for chunk, doc in rows
    ]
    scored = [item for item in scored if item.score > 0]
    scored.sort(key=lambda item: item.score, reverse=True)
    return scored[:limit]


def retrieve_vector_evidence(
    db: Session,
    vector: list[float],
    embedding_model: str,
    *,
    limit: int = 3,
) -> list[Evidence]:
    """Run pgvector cosine similarity lookup on active articles."""
    distance = RegulationArticle.embedding.cosine_distance(vector)
    matches = db.execute(
        select(RegulationArticle, OfficialRegulation, distance.label("distance"))
        .join(OfficialRegulation, OfficialRegulation.id == RegulationArticle.regulation_id)
        .where(
            OfficialRegulation.active.is_(True),
            OfficialRegulation.embedding_model == embedding_model,
            RegulationArticle.embedding.is_not(None),
        )
        .order_by(distance, RegulationArticle.id)
        .limit(limit)
    )
    return [
        _evidence_from_row(chunk, doc, angular_similarity(float(cosine_distance)))
        for chunk, doc, cosine_distance in matches
    ]


def merge_hybrid_evidence(
    fts_matches: Sequence[Evidence],
    vector_matches: Sequence[Evidence],
    *,
    limit: int = 3,
    min_fts_score: float = MIN_FTS_SCORE,
    min_vector_score: float = 0.70,
) -> list[Evidence]:
    """Combine FTS and vector candidates via Reciprocal Rank Fusion and gate weak matches."""
    rrf_scores: dict[tuple[str, str, int], float] = {}
    best_evidence: dict[tuple[str, str, int], Evidence] = {}

    for rank_idx, item in enumerate(fts_matches, start=1):
        if not isfinite(item.score) or item.score < min_fts_score:
            continue
        key = (item.resolution, item.article.number, item.article.ordinal)
        rrf_scores[key] = rrf_scores.get(key, 0.0) + (1.0 / (60 + rank_idx))
        best_evidence[key] = item

    for rank_idx, item in enumerate(vector_matches, start=1):
        if not isfinite(item.score) or item.score < min_vector_score:
            continue
        key = (item.resolution, item.article.number, item.article.ordinal)
        rrf_scores[key] = rrf_scores.get(key, 0.0) + (1.0 / (60 + rank_idx))
        existing = best_evidence.get(key)
        if existing is None or item.score > existing.score:
            best_evidence[key] = item

    ordered_keys = sorted(rrf_scores, key=lambda key: rrf_scores[key], reverse=True)
    return [best_evidence[key] for key in ordered_keys[:limit]]


def try_deterministic_selection(
    matches: Sequence[Evidence],
    *,
    exact_match: bool = False,
) -> RegulationAnswer | None:
    """Return a zero-token deterministic answer for exact matches or clear top-1 FTS hits."""
    if not matches:
        return None
    if exact_match and len(matches) == 1:
        return build_answered_response(matches[0], source_path="exact_lookup")
    if len(matches) == 1 and matches[0].score >= HIGH_CONFIDENCE_FTS_SCORE:
        return build_answered_response(matches[0], source_path="deterministic_fts")
    if (
        len(matches) >= 2
        and matches[0].score >= HIGH_CONFIDENCE_FTS_SCORE
        and (matches[0].score - matches[1].score) >= HIGH_CONFIDENCE_MARGIN
    ):
        return build_answered_response(matches[0], source_path="deterministic_fts")
    return None


def _truncate_chunk(text: str, max_chars: int) -> str:
    cleaned = " ".join((text or "").split())
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max(1, max_chars - 1)].rstrip() + "…"


def build_compact_context(
    question: str,
    matches: Sequence[Evidence],
    history: Sequence[RegulationHistoryTurn] = (),
    *,
    max_chars: int = 750,
) -> str:
    """Build compact untrusted JSON payload with bounded chunks and last 2 turns only."""
    payload: dict[str, object] = {
        "question": question,
        "excerpts": [
            {"index": index, "text": _truncate_chunk(match.article.content, max_chars)}
            for index, match in enumerate(matches, start=1)
        ],
    }
    if history:
        payload["history"] = [
            {"role": turn.role, "text": turn.text[:200]}
            for turn in history[-2:]
        ]
    return json.dumps(payload, ensure_ascii=False)
