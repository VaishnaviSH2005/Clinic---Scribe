import type {
  AiEntities,
  AiRecommendation,
  AiStatus,
  ClinicalSummary,
  SoapNote,
  TranscriptSegment,
} from "./ai";

export type ConsultationStatus =
  "draft" | "in_progress" | "ai_processing" | "pending_review" | "approved";

export type ConsultationLanguage = "en" | "kn";

export const LANGUAGE_LABEL: Record<ConsultationLanguage, string> = {
  en: "English",
  kn: "Kannada",
};

export interface AudioValidationResult {
  verdict: "accept" | "accept_with_warning" | "reject";
  reason_code: string;
  message: string;
  overridable: boolean;
  warnings: string[];
  metrics: Record<string, unknown>;
}

export interface ClinicalRelevance {
  category:
    | "clinical_consultation"
    | "non_clinical_conversation"
    | "media_or_podcast"
    | "song_lyrics"
    | "unclear";
  confidence: "high" | "medium" | "low";
  reason: string;
  method: "llm" | "rules_fallback" | "too_short";
  decision: "proceed" | "review" | "flag_non_clinical";
  override?: { by: string; at: string };
}

export interface Consultation {
  id: string;
  hospital_id: string;
  patient_id: string;
  doctor_id: string;
  appointment_id: string | null;
  department_id: string;
  status: ConsultationStatus;
  language: ConsultationLanguage;
  chief_complaint: string | null;
  doctor_notes: string | null;
  started_at: string | null;
  ended_at: string | null;
  approved_at: string | null;
  approved_by: string | null;
  created_at: string;
}

export interface ConsultationTranscript {
  id: string;
  raw_transcript: TranscriptSegment[];
  cleaned_transcript: TranscriptSegment[] | null;
  audio_file_url: string | null;
  audio_duration_seconds: number | null;
  manually_edited: boolean;
  detected_language: string | null;
  english_transcript: TranscriptSegment[] | null;
  audio_validation: AudioValidationResult | null;
  clinical_relevance: ClinicalRelevance | null;
  translation_review: { status: "pending" | "confirmed"; edited?: boolean } | null;
  audio_attempts: {
    audio_file_url: string;
    replaced_at: string;
    verdict: string | null;
    reason_code: string | null;
  }[];
}

export interface MedicalAlerts {
  known_allergies: string[];
  chronic_diseases: string[];
  current_medications: string[];
}

export interface PreviousConsultation {
  id: string;
  started_at: string | null;
  chief_complaint: string | null;
  status: ConsultationStatus;
}

export interface ConsultationPatientContext {
  id: string;
  full_name: string;
  uhid: string;
  age: number;
  gender: string;
  blood_group: string | null;
  medical_alerts: MedicalAlerts;
  previous_consultations: PreviousConsultation[];
}

export interface VitalsHistoryPoint {
  consultation_id: string;
  recorded_at: string;
  vitals: Record<string, string>;
}

export interface ConsultationContext {
  doctor_name: string | null;
  department_name: string | null;
  hospital_name: string | null;
}

export interface ConsultationWorkspace {
  consultation: Consultation;
  transcript: ConsultationTranscript;
  patient: ConsultationPatientContext;
  ai_status: AiStatus;
  entities: AiEntities | null;
  soap: SoapNote | null;
  summary: ClinicalSummary | null;
  recommendations: AiRecommendation[];
  vitals_history: VitalsHistoryPoint[];
  context: ConsultationContext;
}

export interface ConsultationStartPayload {
  patient_id: string;
  language?: ConsultationLanguage;
  appointment_id?: string;
  chief_complaint?: string;
}

export interface ConsultationUpdatePayload {
  chief_complaint?: string;
  doctor_notes?: string;
}

export type ConsultationScope = "active" | "previous" | "drafts";
