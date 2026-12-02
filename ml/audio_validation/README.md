# Audio validation (runs before transcription)

Whisper will "transcribe" a song or a podcast, so it cannot tell us whether a recording is a consultation.
`ai-services/speech/audio_validation.py` therefore checks the **audio** first, using three independent signals,
none of which looks at medical keywords:

| Signal | What | Source |
|---|---|---|
| Signal quality | duration, level, clipping, silence, crude SNR | computed from the decoded waveform |
| Speech activity | share of the file that is speech | Silero VAD (bundled with faster-whisper) |
| Audio class | speech / singing / music / silence / other per 0.975 s window | **YAMNet** (Google, Apache-2.0, 521 AudioSet classes), `yamnet.tflite` run with LiteRT |

Language-agnostic: it behaves the same for English and Kannada.

## Decisions

| Input | Result | Doctor can override? |
|---|---|---|
| Doctor-patient conversation | accept | n/a |
| Song / music | **reject** | no |
| Silence | **reject** | no |
| Extremely noisy | **reject** ("record again somewhere quieter") | no |
| Too short (< 3 s) / unreadable file | reject | no |
| Speech with background music, or moderate noise / clipping | accept **with a warning** | n/a |

After transcription an LLM judges the *content* (`clinical_relevance.py`): podcasts, general chat and song
lyrics are flagged, unclear text goes to review. Those flags **can** be confirmed by the treating doctor
(audited); acoustic rejections cannot. No entities, SOAP note, summary or recommendations are ever produced
from rejected or flagged audio.

## Evaluation (`evaluate.py`)

Real recordings from Wikimedia Commons (public domain / CC), Windows and neural TTS dialogues in English and
Kannada, and synthetic silence / noise / mixtures built at exact SNRs. The audio is **not** stored in the repo.

| Group | Result |
|---|---|
| Real music (3) and songs (4) | all rejected |
| Real speech incl. an Odia conversation, TTS dialogue (English, Kannada) | all accepted |
| Silence, room noise, white noise, 1 s clip | all rejected |
| Speech in white noise 20 / 10 dB | accepted; 5 / 0 dB accepted with warning; -5 dB rejected |
| Speech over music, music 10 dB below speech | borderline (English over piano rejected, Kannada accepted with warning) |
| Speech over music at equal level | rejected |

21 / 21 labelled cases correct.

### Honest limits
* **Small evaluation set** (a dozen real clips, mostly clean). Real clinic recordings (fans, corridors, phones)
  have not been tested.
* The noise rule (`min_snr_db`) was adjusted from 6 -> 5 dB and made independent of the speech share **after**
  the first run on this same set. Treat the thresholds as starting values to re-tune on real recordings.
* Speech with loud background music can be rejected as "music"; the doctor then re-records.
* The SNR estimate is crude (loud frames vs. noise floor).
* YAMNet is an AudioSet model; it does not know about clinical context. Content is judged separately.

## Kannada

Consultations have a language (`en` or `kn`), chosen when the consultation starts. Kannada changes four things:

1. **Speech recognition**: Whisper with `language="kn"` and a larger model (`WHISPER_MODEL_SIZE_KN`, default `medium`).
   If the audio is confidently the *other* supported language, that language is used instead of the doctor's choice.
2. **No live captions** (the tiny live model cannot recognise Kannada).
3. **Translation**: the Kannada transcript is machine-translated to English for the English-only NLP and
   documentation stages. The original is always kept.
4. **Mandatory doctor verification**: before any entities, SOAP note, summary or recommendation exists, the doctor
   sees the Kannada beside the editable English (with per-line recognition confidence) and confirms it. Notes are generated
   only from the English the doctor confirmed. The confirmation (and whether it was edited) is audited.

### Measured quality (why step 4 exists)
Tested on a made-up 5-line Kannada doctor-patient dialogue (clean neural-TTS speech, i.e. *easier* than a real clinic):

| Model | Result |
|---|---|
| Whisper `small` | unusable: garbled mixed-script text; 103 s for a 12 s clip on CPU |
| Whisper `medium` | partly readable Kannada, but sentences are missed or garbled; ~8 min for a 12 s clip in the pipeline on CPU |

Run through the pipeline *without* verification, the result was **clinically wrong**: the translation invented content
("from Bangalore", "stopped alcohol"), lost the chest-pain and blood-pressure sentences, and turned "no fever" into
"fever present", from which a SOAP note was generated. That is why nothing is generated automatically for Kannada.

### Not ready for production use as-is
* **Speed**: unusable on CPU for real consultations (minutes of compute per second of audio). Needs a GPU, or a hosted
  Kannada ASR whose data-protection terms suit patient audio, behind the same `Transcriber` interface.
* **Accuracy**: Whisper's Kannada is weak. A Kannada-tuned model (for example AI4Bharat's IndicConformer / IndicWhisper)
  should be evaluated on real, consented clinic audio before relying on this.
* **Translation**: done by whichever LLM is configured (here NVIDIA). It was not evaluated for Kannada.
* The evaluation used synthetic dialogue only; no real Kannada patient audio was used.
