"""Kannada -> English translation of transcript segments, for the English-only clinical NLP and
documentation stages. The original Kannada transcript is always kept; the translation is machine
output and is labelled as such everywhere it is shown."""

import json

CHUNK = 25  # segments per LLM call (keeps each response within the provider's output limit)


class TranslationError(RuntimeError):
    pass


async def translate_segments(client, segments: list[dict], source_language: str = "kn") -> list[dict]:
    """Returns segments with identical timing/speaker/confidence and English `text`."""
    out: list[dict] = []
    for start in range(0, len(segments), CHUNK):
        chunk = segments[start : start + CHUNK]
        payload = {
            "source_language": source_language,
            "segments": [{"i": i, "text": s["text"]} for i, s in enumerate(chunk)],
        }
        result = await client.generate_structured("translate", payload, required_keys=("segments",))
        items = result.get("segments")
        if not isinstance(items, list):
            raise TranslationError("Translation response had no segment list.")
        by_index = {int(item["i"]): str(item["text"]).strip() for item in items if "i" in item and "text" in item}
        if set(by_index) != set(range(len(chunk))):
            raise TranslationError(
                f"Translation returned {len(by_index)} of {len(chunk)} segments; refusing a partial translation."
            )
        for i, original in enumerate(chunk):
            out.append({**original, "text": by_index[i]})
    json.dumps(out)  # fail early if anything is not serialisable
    return out
