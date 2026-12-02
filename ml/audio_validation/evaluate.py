"""Evaluates ai-services/speech/audio_validation.py on labelled audio.

    python evaluate.py --real <folder> --tts <folder> [--visit <wav>]

File-name prefixes carry the expected class:
    music_* / song_*            -> must be rejected
    speech_* / conv_* / en_* / kn_* / visit* -> must proceed (accept or accept_with_warning)
Synthetic cases (silence, noise, speech in noise, speech over music) are built in memory from the
speech files so SNR and mixing levels are exact. The audio itself is NOT stored in the repo (licences
differ); see ml/audio_validation/README.md for sources.
"""

import argparse
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-services" / "speech"))
import audio_validation as av  # noqa: E402

MAX_SECONDS = 90


def load(path: Path) -> np.ndarray:
    return av.load_audio(str(path))[: av.SAMPLE_RATE * MAX_SECONDS]


def mix_at_snr(speech: np.ndarray, other: np.ndarray, snr_db: float) -> np.ndarray:
    other = np.resize(other, len(speech))
    p_s, p_o = np.mean(speech**2), np.mean(other**2) + 1e-12
    scale = np.sqrt(p_s / (p_o * 10 ** (snr_db / 10)))
    mixed = speech + other * scale
    return mixed / max(1.0, float(np.abs(mixed).max()))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--real", type=Path, required=True)
    parser.add_argument("--tts", type=Path, required=True)
    parser.add_argument("--visit", type=Path)
    args = parser.parse_args()

    cases: list[tuple[str, str, np.ndarray]] = []  # (name, expect, audio) expect: reject | proceed | any
    files = sorted([*args.real.iterdir(), *args.tts.iterdir(), *([args.visit] if args.visit else [])])
    speech_arrays: dict[str, np.ndarray] = {}
    music_arrays: dict[str, np.ndarray] = {}
    for f in files:
        audio = load(f)
        stem = f.stem
        expect = "reject" if stem.startswith(("music_", "song_")) else "proceed"
        cases.append((f.name, expect, audio))
        if stem in ("en_clinical", "kn_clinical"):
            speech_arrays[stem] = audio
        if stem.startswith("music_piano"):
            music_arrays["piano"] = audio
        if stem.startswith("music_haydn"):
            music_arrays["orchestra"] = audio

    rng = np.random.default_rng(0)
    sr = av.SAMPLE_RATE
    cases.append(("synthetic_silence_digital", "reject", np.zeros(sr * 30, dtype=np.float32)))
    cases.append(("synthetic_silence_room_noise", "reject", (rng.normal(0, 1e-4, sr * 30)).astype(np.float32)))
    cases.append(("synthetic_white_noise", "reject", (rng.normal(0, 0.1, sr * 30)).astype(np.float32)))
    cases.append(("synthetic_too_short_1s", "reject", speech_arrays["en_clinical"][:sr]))
    for name, speech in speech_arrays.items():
        for snr in (20, 10, 5, 0, -5):
            noise = rng.normal(0, 1, len(speech)).astype(np.float32)
            expect = "reject" if snr <= -5 else "any"
            cases.append((f"{name}_in_white_noise_{snr}dB", expect, mix_at_snr(speech, noise, snr)))
        for label, music in music_arrays.items():
            for snr in (10, 0):
                cases.append((f"{name}_over_{label}_{snr}dB", "any", mix_at_snr(speech, music, snr)))

    rows, correct, total = [], 0, 0
    for name, expect, audio in cases:
        result = av.decide(audio)
        m = result.metrics
        shares = m.get("yamnet_shares", {})
        proceed = result.verdict != "reject"
        ok = expect == "any" or (expect == "proceed") == proceed
        if expect != "any":
            total += 1
            correct += ok
        rows.append(
            (
                name,
                expect,
                result.verdict,
                result.reason_code,
                ok,
                shares,
                m.get("snr_db"),
                m.get("vad_speech_ratio"),
            )
        )
    for name, expect, verdict, reason, ok, shares, snr, vad in rows:
        flag = "OK  " if ok else "FAIL"
        music_share = round(shares.get("music", 0) + shares.get("singing", 0), 2) if shares else "-"
        print(
            f"{flag} {name:42s} expect={expect:8s} -> {verdict:20s} {reason:12s} "
            f"speech={shares.get('speech', '-')} music+sing={music_share} snr={snr} vad={vad}"
        )
    print(f"\nlabelled cases correct: {correct}/{total}")


if __name__ == "__main__":
    main()
