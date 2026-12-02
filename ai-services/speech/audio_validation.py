"""Acoustic validation of a consultation recording, run BEFORE any transcription.

Whisper will happily "transcribe" a song or a podcast, so it cannot tell us whether the audio is
a doctor-patient consultation. This stage uses three independent signals:

  1. Signal quality   - duration, level, clipping, silence share, a crude signal-to-noise estimate.
  2. Speech activity  - Silero VAD (the VAD bundled with faster-whisper): how much of the file is speech.
  3. Audio class      - YAMNet (Google, Apache-2.0, 521 AudioSet classes) scored on every 0.975 s window
                        and grouped into speech / singing / music / silence / other.

It is deliberately language-agnostic (works the same for English and Kannada) and never looks at
medical keywords. Whether the *content* is clinical is judged later, on the transcript
(see `clinical_relevance.py`). Thresholds are documented in THRESHOLDS and evaluated in
`ml/audio_validation/evaluate.py`.
"""

import csv
from dataclasses import asdict, dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np

MODEL_DIR = Path(__file__).parent / "models"
SAMPLE_RATE = 16_000
WINDOW = 15_600  # YAMNet input: 0.975 s
HOP = 7_800  # 0.48 s

# AudioSet class indices from yamnet_class_map.csv (checked against the csv in `_groups`).
SPEECH_IDX = (0, 2, 3)  # Speech, Conversation, Narration/monologue
SINGING_IDX = (24, 25, 27, 28, 30, 31)  # Singing, Choir, Chant, Mantra, Synthetic singing, Rapping
MUSIC_IDX = tuple(range(132, 277))  # Music ... Scary music (instruments, genres, moods)
SILENCE_IDX = (494,)

THRESHOLDS = {
    "min_duration_s": 3.0,
    "silent_rms_dbfs": -60.0,  # whole-file RMS below this = silence
    "min_speech_seconds": 1.5,  # VAD speech needed to call it a conversation at all
    "music_share_reject": 0.55,  # share of windows that are music/singing ...
    "speech_share_reject": 0.20,  # ... while speech is rarer than this => music / song
    "music_share_mixed": 0.25,  # music this common alongside speech => process cautiously
    "min_speech_share": 0.15,  # below this (and low VAD ratio) => no speech detected
    "min_snr_db": 5.0,  # below this the recording is too noisy to trust
    "warn_snr_db": 12.0,
    "warn_clipping": 0.01,
}


@dataclass
class AudioValidation:
    verdict: str  # accept | accept_with_warning | reject
    reason_code: str
    message: str
    # True when a doctor may knowingly override (never for silence / music).
    overridable: bool
    metrics: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


REJECTION_MESSAGE = (
    "This audio does not appear to contain a suitable clinical consultation. "
    "Please upload a doctor-patient recording."
)


@lru_cache(maxsize=1)
def _interpreter():
    from ai_edge_litert.interpreter import Interpreter

    interpreter = Interpreter(model_path=str(MODEL_DIR / "yamnet.tflite"))
    interpreter.allocate_tensors()
    return interpreter


@lru_cache(maxsize=1)
def _groups() -> dict[str, list[int]]:
    with (MODEL_DIR / "yamnet_class_map.csv").open(encoding="utf-8") as handle:
        names = {int(r["index"]): r["display_name"] for r in csv.DictReader(handle)}
    # Fail loudly if the model/class-map pair ever changes under us.
    assert names[0] == "Speech" and names[24] == "Singing" and names[132] == "Music" and names[494] == "Silence"
    return {
        "speech": list(SPEECH_IDX),
        "singing": list(SINGING_IDX),
        "music": list(MUSIC_IDX),
        "silence": list(SILENCE_IDX),
    }


def classify_windows(audio: np.ndarray) -> np.ndarray:
    """Per-window group scores: columns = speech, singing, music, silence, other(max of the rest)."""
    interpreter = _interpreter()
    input_index = interpreter.get_input_details()[0]["index"]
    output_index = interpreter.get_output_details()[0]["index"]
    if len(audio) < WINDOW:
        audio = np.pad(audio, (0, WINDOW - len(audio)))
    groups = _groups()
    claimed = {i for idx in groups.values() for i in idx}
    other_idx = [i for i in range(521) if i not in claimed]
    rows = []
    for start in range(0, len(audio) - WINDOW + 1, HOP):
        interpreter.set_tensor(input_index, audio[start : start + WINDOW].astype(np.float32))
        interpreter.invoke()
        scores = interpreter.get_tensor(output_index)[0]
        rows.append(
            [
                scores[groups["speech"]].max(),
                scores[groups["singing"]].max(),
                scores[groups["music"]].max(),
                scores[groups["silence"]].max(),
                scores[other_idx].max(),
            ]
        )
    return np.array(rows)


def _frame_db(audio: np.ndarray, frame: int = 400, hop: int = 160) -> np.ndarray:
    count = 1 + max(0, len(audio) - frame) // hop
    frames = np.stack([audio[i * hop : i * hop + frame] for i in range(count)])
    rms = np.sqrt(np.mean(frames**2, axis=1) + 1e-12)
    return 20 * np.log10(rms + 1e-9)


def measure(audio: np.ndarray) -> dict[str, float]:
    db = _frame_db(audio)
    p10, p90 = np.percentile(db, [10, 90])
    return {
        "duration_s": round(len(audio) / SAMPLE_RATE, 2),
        "rms_dbfs": round(float(20 * np.log10(np.sqrt(np.mean(audio**2)) + 1e-9)), 1),
        "clipping_ratio": round(float(np.mean(np.abs(audio) > 0.99)), 4),
        # Crude SNR: loud frames vs the noise floor. Over-estimates for steady music; fine for gating.
        "snr_db": round(float(p90 - p10), 1),
    }


def vad_stats(audio: np.ndarray) -> dict[str, float]:
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    stamps = get_speech_timestamps(audio, VadOptions())
    seconds = sum(s["end"] - s["start"] for s in stamps) / SAMPLE_RATE
    return {
        "vad_speech_seconds": round(seconds, 2),
        "vad_speech_ratio": round(seconds / max(len(audio) / SAMPLE_RATE, 1e-6), 3),
    }


def load_audio(path: str) -> np.ndarray:
    from faster_whisper.audio import decode_audio

    return decode_audio(path, sampling_rate=SAMPLE_RATE)


def decide(audio: np.ndarray) -> AudioValidation:
    t = THRESHOLDS
    metrics = measure(audio)
    if metrics["duration_s"] < t["min_duration_s"]:
        return AudioValidation(
            "reject",
            "too_short",
            "The recording is too short to be a consultation. Please record or upload the full conversation.",
            False,
            metrics,
        )

    vad = vad_stats(audio)
    scores = classify_windows(audio)
    labels = scores.argmax(axis=1)  # 0 speech, 1 singing, 2 music, 3 silence, 4 other
    n = len(labels)
    shares = {
        "speech": float(np.mean(labels == 0)),
        "singing": float(np.mean(labels == 1)),
        "music": float(np.mean(labels == 2)),
        "silence": float(np.mean(labels == 3)),
        "other": float(np.mean(labels == 4)),
    }
    music_share = shares["singing"] + shares["music"]
    metrics |= vad
    metrics["yamnet_windows"] = n
    metrics["yamnet_shares"] = {k: round(v, 3) for k, v in shares.items()}
    metrics["mean_speech_score"] = round(float(scores[:, 0].mean()), 3)
    metrics["mean_music_score"] = round(float(max(scores[:, 1].mean(), scores[:, 2].mean())), 3)

    # 1. Silence: nothing audible, or the classifier says silence and the VAD found no speech.
    if metrics["rms_dbfs"] < t["silent_rms_dbfs"] or (
        shares["silence"] >= 0.8 and vad["vad_speech_seconds"] < t["min_speech_seconds"]
    ):
        return AudioValidation(
            "reject",
            "silence",
            "No sound was detected in this recording. Check the microphone and record again.",
            False,
            metrics,
        )

    # 2. Songs / music without a conversation.
    if music_share >= t["music_share_reject"] and shares["speech"] < t["speech_share_reject"]:
        kind = "song" if shares["singing"] >= shares["music"] else "music"
        return AudioValidation("reject", f"{kind}", REJECTION_MESSAGE, False, metrics)

    # 3. No usable speech at all.
    if shares["speech"] < t["min_speech_share"] and vad["vad_speech_seconds"] < t["min_speech_seconds"]:
        return AudioValidation(
            "reject",
            "no_speech",
            "No clear speech was detected. " + REJECTION_MESSAGE,
            False,
            metrics,
        )

    # 4. Too noisy to trust a transcript (speech barely above the noise floor).
    if metrics["snr_db"] < t["min_snr_db"]:
        return AudioValidation(
            "reject",
            "too_noisy",
            "The recording is too noisy to transcribe reliably. Please record again somewhere quieter.",
            False,
            metrics,
        )

    warnings: list[str] = []
    verdict, reason, message = "accept", "ok", "Audio looks suitable for transcription."
    if music_share >= t["music_share_mixed"]:
        verdict, reason = "accept_with_warning", "mixed_music"
        warnings.append("Background music was detected alongside speech. The transcript may be less accurate.")
    if metrics["snr_db"] < t["warn_snr_db"]:
        verdict, reason = "accept_with_warning", reason if reason != "ok" else "noisy"
        warnings.append("The recording is somewhat noisy. Check the transcript carefully.")
    if metrics["clipping_ratio"] > t["warn_clipping"]:
        verdict, reason = "accept_with_warning", reason if reason != "ok" else "clipping"
        warnings.append("The recording is distorted (clipping). Check the transcript carefully.")
    if verdict != "accept":
        message = "Audio can be processed, but with reduced reliability."
    return AudioValidation(verdict, reason, message, False, metrics, warnings)


def validate_audio(path: str) -> AudioValidation:
    """Entry point. Never raises for bad audio; an unreadable file is simply a rejection."""
    try:
        audio = load_audio(path)
    except Exception as exc:  # noqa: BLE001 - PyAV raises many types for corrupt/unsupported files
        return AudioValidation(
            "reject",
            "unreadable",
            "This file could not be read as audio. Please upload a valid recording (WAV, MP3, M4A, WebM or OGG).",
            False,
            {"error": str(exc)[:200]},
        )
    return decide(audio)
