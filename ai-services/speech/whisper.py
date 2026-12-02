"""Faster-Whisper (local) implementation of the Transcriber interface
(PRD Ch3.6 — default MVP provider, no external API cost).

The model is loaded lazily and cached at module scope so repeated
transcriptions within the same worker process do not reload weights.
"""

import math
from functools import lru_cache

from .provider import Transcriber, TranscriptSegment


@lru_cache(maxsize=1)
def _load_model(model_size: str, device: str, compute_type: str):
    from faster_whisper import WhisperModel

    return WhisperModel(model_size, device=device, compute_type=compute_type)


class WhisperTranscriber(Transcriber):
    """PRD Ch17.3 — STT provider is a config value, never a code branch.

    Faster-Whisper has no speaker-diarization output on its own, so every
    segment is labelled "unknown" (PRD Ch10.4 allows this — indicating
    uncertainty is preferred over inventing a speaker label).
    """

    SUPPORTED = ("en", "kn")
    MISMATCH_CONFIDENCE = 0.7

    def __init__(self, model_size: str = "small", device: str = "cpu", compute_type: str = "int8"):
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        # Set by transcribe(): what the audio sounds like, and the language actually used.
        self.detected_language: str | None = None
        self.detected_probability: float | None = None
        self.used_language: str | None = None

    def transcribe(self, audio_file: str, language: str | None = None) -> list[TranscriptSegment]:
        model = _load_model(self.model_size, self.device, self.compute_type)
        used = language
        if language in self.SUPPORTED:
            # Forcing the wrong language yields garbage, so check what the audio really is. Only a
            # confident detection of the *other* supported language overrides the doctor's choice.
            from faster_whisper.audio import decode_audio

            detected, probability, _all = model.detect_language(decode_audio(audio_file, sampling_rate=16000))
            self.detected_language, self.detected_probability = detected, float(probability)
            if detected in self.SUPPORTED and detected != language and probability >= self.MISMATCH_CONFIDENCE:
                used = detected
        self.used_language = used
        segments, _info = model.transcribe(
            audio_file,
            language=used,
            beam_size=5,
            vad_filter=True,
            # Prevents one bad window from snowballing into a repetition loop (seen with non-English audio).
            condition_on_previous_text=False,
        )

        result: list[TranscriptSegment] = []
        for segment in segments:
            text = segment.text.strip()
            if not text:
                continue
            # exp(avg token log-probability): the recogniser's own confidence for this segment
            # (~0.8-0.95 for clean speech, much lower for garbled or unfamiliar-language audio).
            # Word-level probabilities are not available without word timestamps, so they are not used.
            avg_logprob = getattr(segment, "avg_logprob", None)
            confidence = math.exp(avg_logprob) if avg_logprob is not None else 0.5
            confidence = max(0.0, min(1.0, confidence))
            result.append(
                TranscriptSegment(
                    speaker="unknown",
                    text=text,
                    timestamp_start=round(segment.start, 2),
                    timestamp_end=round(segment.end, 2),
                    confidence=round(confidence, 3),
                )
            )
        return result
