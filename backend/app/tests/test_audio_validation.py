"""Audio gate: acoustic validation (speech vs music vs silence vs noise) and the content-relevance /
translation helpers that run after transcription. Fixtures: a synthetic 7 s dialogue (Windows TTS) and an
8 s public-domain piano clip; everything else is generated in memory."""

import json
from pathlib import Path

import numpy as np
import pytest

from app.core import ai_bridge  # noqa: F401  (adds ai-services/ to sys.path)

DATA = Path(__file__).parent / "data"
SR = 16_000


def _av():
    from speech import audio_validation

    return audio_validation


def _speech() -> np.ndarray:
    return _av().load_audio(str(DATA / "speech_dialogue_7s.wav"))


def _mix(speech: np.ndarray, other: np.ndarray, snr_db: float) -> np.ndarray:
    other = np.resize(other, len(speech))
    scale = np.sqrt(np.mean(speech**2) / (np.mean(other**2) * 10 ** (snr_db / 10)))
    mixed = speech + other * scale
    return mixed / max(1.0, float(np.abs(mixed).max()))


class TestAcousticValidation:
    def test_clean_speech_is_accepted(self):
        result = _av().validate_audio(str(DATA / "speech_dialogue_7s.wav"))
        assert result.verdict == "accept" and result.reason_code == "ok"
        assert result.metrics["yamnet_shares"]["speech"] > 0.8

    def test_music_is_rejected_and_not_overridable(self):
        result = _av().validate_audio(str(DATA / "piano_8s.wav"))
        assert result.verdict == "reject" and result.reason_code in ("music", "song")
        assert result.overridable is False
        assert "suitable clinical consultation" in result.message

    def test_digital_silence_is_rejected(self):
        result = _av().decide(np.zeros(SR * 10, dtype=np.float32))
        assert (result.verdict, result.reason_code) == ("reject", "silence")

    def test_room_noise_floor_is_treated_as_silence(self):
        rng = np.random.default_rng(1)
        result = _av().decide((rng.normal(0, 1e-4, SR * 10)).astype(np.float32))
        assert (result.verdict, result.reason_code) == ("reject", "silence")

    def test_loud_noise_without_speech_is_rejected(self):
        rng = np.random.default_rng(2)
        result = _av().decide((rng.normal(0, 0.1, SR * 10)).astype(np.float32))
        assert result.verdict == "reject" and result.reason_code in ("no_speech", "too_noisy")

    def test_clip_that_is_too_short_is_rejected(self):
        result = _av().decide(_speech()[:SR])
        assert (result.verdict, result.reason_code) == ("reject", "too_short")

    def test_speech_buried_in_noise_is_rejected_as_too_noisy(self):
        rng = np.random.default_rng(3)
        noise = rng.normal(0, 1, len(_speech())).astype(np.float32)
        result = _av().decide(_mix(_speech(), noise, -5))
        assert (result.verdict, result.reason_code) == ("reject", "too_noisy")

    def test_moderate_noise_is_accepted_with_a_warning(self):
        rng = np.random.default_rng(4)
        noise = rng.normal(0, 1, len(_speech())).astype(np.float32)
        result = _av().decide(_mix(_speech(), noise, 2))
        assert result.verdict == "accept_with_warning" and result.warnings

    def test_unreadable_file_is_a_rejection_not_a_crash(self, tmp_path):
        bad = tmp_path / "broken.mp3"
        bad.write_bytes(b"this is not audio")
        result = _av().validate_audio(str(bad))
        assert (result.verdict, result.reason_code) == ("reject", "unreadable")

    def test_result_is_json_serialisable(self):
        json.dumps(_av().validate_audio(str(DATA / "speech_dialogue_7s.wav")).to_dict())

    def test_class_map_matches_the_model(self):
        # The index groups are hard-wired; this fails loudly if the csv/model pair ever changes.
        assert set(_av()._groups()) == {"speech", "singing", "music", "silence"}


class _FakeLlm:
    def __init__(self, payload=None, error=None):
        self.payload, self.error, self.calls = payload, error, []

    async def generate_structured(self, name, context, *, required_keys):
        self.calls.append((name, context))
        if self.error:
            raise self.error
        return self.payload


LONG_TEXT = [
    {"text": "word " * 30, "timestamp_start": 0, "timestamp_end": 5, "confidence": 0.9, "speaker": "unknown"}
]


class TestClinicalRelevance:
    async def test_clinical_conversation_proceeds(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm(
            {"category": "clinical_consultation", "confidence": "high", "reason": "Doctor asks about symptoms."}
        )
        result = await assess_relevance(client, LONG_TEXT, "en")
        assert (result.decision, result.method) == ("proceed", "llm")

    async def test_non_clinical_is_flagged_not_processed(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm({"category": "media_or_podcast", "confidence": "high", "reason": "A podcast."})
        assert (await assess_relevance(client, LONG_TEXT, "en")).decision == "flag_non_clinical"

    async def test_low_confidence_clinical_still_needs_review(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm({"category": "clinical_consultation", "confidence": "low", "reason": "Maybe."})
        assert (await assess_relevance(client, LONG_TEXT, "en")).decision == "review"

    async def test_unknown_category_from_the_model_degrades_to_unclear(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm({"category": "something_else", "confidence": "high", "reason": "?"})
        result = await assess_relevance(client, LONG_TEXT, "en")
        assert (result.category, result.decision) == ("unclear", "review")

    async def test_very_short_transcript_is_not_judged(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm({"category": "clinical_consultation", "confidence": "high", "reason": "x"})
        result = await assess_relevance(client, [{"text": "hello doctor"}], "en")
        assert (result.method, result.decision) == ("too_short", "review")
        assert client.calls == []  # no LLM call is wasted on a transcript that cannot be judged

    async def test_llm_failure_never_silently_approves(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm(error=RuntimeError("provider down"))
        kannada = await assess_relevance(client, LONG_TEXT, "kn")
        assert (kannada.method, kannada.decision) == ("rules_fallback", "review")

    async def test_english_fallback_keeps_medical_terms_as_review_only(self):
        from speech.clinical_relevance import assess_relevance

        text = [{"text": "I have had chest pain and fever for three days and I feel dizzy, no cough though. " * 2}]
        result = await assess_relevance(_FakeLlm(error=RuntimeError("down")), text, "en")
        # keyword evidence alone is never enough to proceed automatically
        assert result.method == "rules_fallback" and result.decision == "review"

    async def test_transcript_sent_to_the_model_is_bounded(self):
        from speech.clinical_relevance import assess_relevance

        client = _FakeLlm({"category": "unclear", "confidence": "low", "reason": "x"})
        await assess_relevance(client, [{"text": "word " * 20000}], "en")
        assert len(client.calls[0][1]["transcript"]) <= 12000


SEGMENTS = [
    {"text": f"kannada {i}", "speaker": "unknown", "timestamp_start": i, "timestamp_end": i + 1, "confidence": 0.8}
    for i in range(30)
]


class _Translator:
    def __init__(self, drop=False):
        self.drop = drop

    async def generate_structured(self, name, context, *, required_keys):
        assert name == "translate" and context["source_language"] == "kn"
        items = [{"i": s["i"], "text": f"english {s['text']}"} for s in context["segments"]]
        return {"segments": items[:-1] if self.drop else items}


class TestTranslation:
    async def test_keeps_timing_and_chunks_long_transcripts(self):
        from speech.translation import translate_segments

        out = await translate_segments(_Translator(), SEGMENTS)
        assert len(out) == 30  # 30 segments = two chunks of <=25
        assert out[0]["text"] == "english kannada 0" and out[27]["text"] == "english kannada 27"
        assert out[5]["timestamp_start"] == 5 and out[5]["confidence"] == 0.8

    async def test_partial_translation_is_refused(self):
        from speech.translation import TranslationError, translate_segments

        with pytest.raises(TranslationError):
            await translate_segments(_Translator(drop=True), SEGMENTS[:10])


class TestAudioGateStatus:
    @pytest.mark.parametrize(
        ("decision", "stage"), [("review", "needs_review"), ("flag_non_clinical", "non_clinical")]
    )
    async def test_status_reflects_a_halted_gate(self, monkeypatch, decision, stage):
        from types import SimpleNamespace

        from app.models.enums import ConsultationStatus
        from app.services import ai_pipeline_service as svc

        transcript = SimpleNamespace(
            audio_file_url="/x.wav",
            audio_validation={"verdict": "accept"},
            clinical_relevance={"decision": decision, "reason": "r"},
        )

        class Repo:
            def __init__(self, _db): ...
            async def get_by_consultation_id(self, _id):
                return transcript

        monkeypatch.setattr(svc, "ConsultationTranscriptRepository", Repo)
        consultation = SimpleNamespace(id="c", status=ConsultationStatus.in_progress)
        status = await svc._gate_status(None, consultation)  # type: ignore[arg-type]
        assert status is not None and status.stage == stage

    async def test_doctor_override_reopens_the_gate(self, monkeypatch):
        from types import SimpleNamespace

        from app.models.enums import ConsultationStatus
        from app.services import ai_pipeline_service as svc

        transcript = SimpleNamespace(
            audio_file_url="/x.wav",
            audio_validation={"verdict": "accept"},
            clinical_relevance={"decision": "review", "override": {"by": "d"}},
            detected_language="en",
            english_transcript=None,
            translation_review=None,
        )

        class Repo:
            def __init__(self, _db): ...
            async def get_by_consultation_id(self, _id):
                return transcript

        monkeypatch.setattr(svc, "ConsultationTranscriptRepository", Repo)
        consultation = SimpleNamespace(id="c", status=ConsultationStatus.in_progress)
        assert await svc._gate_status(None, consultation) is None  # type: ignore[arg-type]

    def test_hard_rejection_cannot_be_overridden_or_retried(self):
        from types import SimpleNamespace

        from app.services import ai_pipeline_service as svc

        rejected = SimpleNamespace(audio_validation={"verdict": "reject"})
        with pytest.raises(svc.AiPipelineNotAvailableError):
            svc._assert_audio_gate_open(rejected)  # type: ignore[arg-type]
        svc._assert_audio_gate_open(SimpleNamespace(audio_validation={"verdict": "accept"}))  # type: ignore[arg-type]


class TestTranslationVerification:
    """Kannada text is machine-recognised AND machine-translated; nothing clinical may be generated
    from it until the treating doctor has confirmed the English."""

    @staticmethod
    def _bits(review=None, english=True, language="kn"):
        from types import SimpleNamespace

        consultation = SimpleNamespace(id="c", language=language)
        transcript = SimpleNamespace(
            detected_language=language,
            english_transcript=[{"text": "x"}] if english else None,
            translation_review=review,
        )
        return consultation, transcript

    def test_waits_for_confirmation_until_the_doctor_confirms(self):
        from app.services import ai_pipeline_service as svc

        assert svc._awaiting_translation_check(*self._bits(None)) is True
        assert svc._awaiting_translation_check(*self._bits({"status": "pending"})) is True
        assert svc._awaiting_translation_check(*self._bits({"status": "confirmed"})) is False

    def test_english_consultations_are_never_held(self):
        from app.services import ai_pipeline_service as svc

        assert svc._awaiting_translation_check(*self._bits(None, english=False, language="en")) is False

    def test_failed_translation_is_not_a_verification_step(self):
        from app.services import ai_pipeline_service as svc

        # no English text exists, so there is nothing to verify (the translate stage shows as failed instead)
        assert svc._awaiting_translation_check(*self._bits(None, english=False)) is False

    async def test_status_exposes_the_verification_stage(self, monkeypatch):
        from types import SimpleNamespace

        from app.models.enums import ConsultationStatus
        from app.services import ai_pipeline_service as svc

        _, transcript = self._bits({"status": "pending"})
        transcript.audio_file_url = "/x.mp3"
        transcript.audio_validation = {"verdict": "accept"}
        transcript.clinical_relevance = {"decision": "proceed"}

        class Repo:
            def __init__(self, _db): ...
            async def get_by_consultation_id(self, _id):
                return transcript

        monkeypatch.setattr(svc, "ConsultationTranscriptRepository", Repo)
        consultation = SimpleNamespace(id="c", language="kn", status=ConsultationStatus.in_progress)
        status = await svc._gate_status(None, consultation)  # type: ignore[arg-type]
        assert status is not None and status.stage == "verify_translation"

    async def test_edits_only_change_text_and_must_target_existing_lines(self, monkeypatch):
        import uuid
        from types import SimpleNamespace

        from app.models.enums import ConsultationStatus
        from app.services import ai_pipeline_service as svc

        consultation = SimpleNamespace(
            id=uuid.uuid4(), doctor_id=uuid.uuid4(), language="kn", status=ConsultationStatus.in_progress
        )
        transcript = SimpleNamespace(
            detected_language="kn",
            english_transcript=[{"text": "a", "timestamp_start": 0}, {"text": "b", "timestamp_start": 1}],
            translation_review={"status": "pending"},
            cleaned_transcript=["stale"],
            manually_edited=False,
            updated_at=None,
        )
        audits: list[dict] = []

        class CRepo:
            def __init__(self, _db): ...
            async def get_by_id(self, *_a, **_k):
                return consultation

            async def save(self, c):
                return c

        class TRepo:
            def __init__(self, _db): ...
            async def get_by_consultation_id(self, _id):
                return transcript

            async def save(self, t):
                return t

        async def audit(_db, **kw):
            audits.append(kw)

        monkeypatch.setattr(svc, "ConsultationRepository", CRepo)
        monkeypatch.setattr(svc, "ConsultationTranscriptRepository", TRepo)
        monkeypatch.setattr(svc, "record_audit_event", audit)
        common = dict(consultation_id=consultation.id, hospital_id=uuid.uuid4(), doctor_id=consultation.doctor_id)

        await svc.save_translation_edits(
            None, edits=[svc.TranslationEdit(i=1, text="  I have no fever  ")], **common
        )  # type: ignore[arg-type]
        assert transcript.english_transcript[1]["text"] == "I have no fever"
        assert transcript.english_transcript[1]["timestamp_start"] == 1  # timing untouched
        assert transcript.cleaned_transcript is None and transcript.manually_edited is True
        assert transcript.translation_review == {"status": "pending", "edited": True}
        assert audits[-1]["action"] == "ai_translation_edited"

        for bad in (svc.TranslationEdit(i=5, text="x"), svc.TranslationEdit(i=0, text="   ")):
            with pytest.raises(svc.AiPipelineNotAvailableError):
                await svc.save_translation_edits(None, edits=[bad], **common)  # type: ignore[arg-type]

        await svc.confirm_translation(None, **common)  # type: ignore[arg-type]
        assert transcript.translation_review["status"] == "confirmed" and transcript.translation_review["edited"]
        assert consultation.status == ConsultationStatus.ai_processing
        assert audits[-1]["action"] == "ai_translation_confirmed"

        with pytest.raises(svc.AiPipelineNotAvailableError):  # already confirmed -> nothing to verify
            await svc.confirm_translation(None, **common)  # type: ignore[arg-type]

    async def test_another_doctor_cannot_confirm(self, monkeypatch):
        import uuid
        from types import SimpleNamespace

        from app.models.enums import ConsultationStatus
        from app.services import ai_pipeline_service as svc

        consultation = SimpleNamespace(
            id=uuid.uuid4(), doctor_id=uuid.uuid4(), status=ConsultationStatus.in_progress
        )

        class CRepo:
            def __init__(self, _db): ...
            async def get_by_id(self, *_a, **_k):
                return consultation

        monkeypatch.setattr(svc, "ConsultationRepository", CRepo)
        with pytest.raises(svc.AiPipelineNotAvailableError):
            await svc.confirm_translation(
                None,
                consultation_id=consultation.id,
                hospital_id=uuid.uuid4(),
                doctor_id=uuid.uuid4(),  # type: ignore[arg-type]
            )
