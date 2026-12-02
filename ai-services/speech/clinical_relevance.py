"""Decides whether a transcript is a doctor-patient consultation (runs AFTER transcription).

Primary method: an LLM classifies the whole conversation (works for English and Kannada, and is
not a keyword test). If no LLM is reachable, a weaker rule-based fallback is used for English only
and is marked as such; for Kannada the honest answer without an LLM is "unclear".
"""

from dataclasses import asdict, dataclass
from typing import Any

CATEGORIES = (
    "clinical_consultation",
    "non_clinical_conversation",
    "media_or_podcast",
    "song_lyrics",
    "unclear",
)
MIN_WORDS = 15


@dataclass
class Relevance:
    category: str
    confidence: str  # high | medium | low
    reason: str
    method: str  # llm | rules_fallback | too_short
    # proceed -> continue; review -> doctor must confirm; flag_non_clinical -> flagged, doctor may override
    decision: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _decide(category: str, confidence: str) -> str:
    if category == "clinical_consultation" and confidence in ("high", "medium"):
        return "proceed"
    if category in ("non_clinical_conversation", "media_or_podcast", "song_lyrics") and confidence != "low":
        return "flag_non_clinical"
    return "review"


def transcript_text(segments: list[dict]) -> str:
    return " ".join(str(s.get("text", "")).strip() for s in segments if s.get("text"))


def _fallback(text: str, language: str, entity_extractor) -> Relevance:
    if language != "en":
        return Relevance(
            "unclear", "low", "No language model was available to check this non-English transcript.",
            "rules_fallback", "review",
        )  # fmt: skip
    segments = [{"text": text}]
    found = entity_extractor(segments)
    hits = sum(len(found[k]) for k in ("symptoms", "medications", "allergies", "medical_history"))
    if hits >= 2:
        return Relevance(
            "clinical_consultation", "low",
            "Medical terms were found, but no language model was available to confirm the context.",
            "rules_fallback", "review",
        )  # fmt: skip
    return Relevance(
        "unclear", "low", "Few medical terms were found and no language model was available.",
        "rules_fallback", "review",
    )  # fmt: skip


async def assess_relevance(client, segments: list[dict], language: str) -> Relevance:
    text = transcript_text(segments)
    if len(text.split()) < MIN_WORDS:
        return Relevance(
            "unclear", "low", "The transcript is too short to judge.", "too_short", "review"
        )  # fmt: skip
    try:
        result = await client.generate_structured(
            "relevance",
            {"language": language, "transcript": text[:12000]},
            required_keys=("category", "confidence", "reason"),
        )
        category = result["category"] if result["category"] in CATEGORIES else "unclear"
        confidence = result["confidence"] if result["confidence"] in ("high", "medium", "low") else "low"
        return Relevance(category, confidence, str(result["reason"])[:300], "llm", _decide(category, confidence))
    except Exception:  # noqa: BLE001 - any provider failure must degrade to the safe fallback
        from nlp.entity_extractor import extract_entities

        return _fallback(text, language, extract_entities)
