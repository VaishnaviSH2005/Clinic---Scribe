"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Info, ShieldAlert, Upload } from "lucide-react";

import { ConfirmDialog } from "@/components/dialogs/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { AiStatus } from "@/types/ai";
import type { ConsultationTranscript } from "@/types/consultation";

const ACCEPTED_AUDIO_TYPES = "audio/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav,audio/x-wav";

const REASON_TITLE: Record<string, string> = {
  silence: "No sound detected",
  too_short: "Recording too short",
  too_noisy: "Recording too noisy",
  no_speech: "No speech detected",
  song: "Song detected",
  music: "Music detected",
  unreadable: "File could not be read",
  clinical_consultation: "Could not be confirmed as a consultation",
  non_clinical_conversation: "Non-clinical conversation",
  media_or_podcast: "Podcast or media recording",
  song_lyrics: "Song lyrics",
  unclear: "Content unclear",
};

interface AudioGateBannerProps {
  aiStatus: AiStatus;
  transcript: ConsultationTranscript;
  readOnly: boolean;
  busy: boolean;
  onUploadCorrected: (file: File) => void;
  onConfirmClinical: () => void;
  confirming: boolean;
}

// Shown when the audio gate stopped processing (or processed with reduced reliability). Hard
// rejections (music, silence, noise) can only be fixed by uploading a corrected recording;
// content flags (non-clinical / unclear) can additionally be confirmed by the treating doctor.
export function AudioGateBanner({
  aiStatus,
  transcript,
  readOnly,
  busy,
  onUploadCorrected,
  onConfirmClinical,
  confirming,
}: AudioGateBannerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const validation = transcript.audio_validation;
  const relevance = transcript.clinical_relevance;

  const rejected = aiStatus.stage === "audio_rejected";
  const flagged = aiStatus.stage === "needs_review" || aiStatus.stage === "non_clinical";

  if (!rejected && !flagged) {
    // Processed, but with caveats worth showing.
    const warnings = validation?.verdict === "accept_with_warning" ? validation.warnings : [];
    if (warnings.length === 0) return null;
    return (
      <div className="flex items-start gap-2 border-b border-border bg-warning/5 px-6 py-3 text-body text-text-primary">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>{warnings.join(" ")}</span>
      </div>
    );
  }

  const code = rejected ? validation?.reason_code : relevance?.category;
  const title = (code && REASON_TITLE[code]) || "Recording needs attention";
  const message = rejected
    ? validation?.message
    : relevance?.decision === "flag_non_clinical"
      ? "This audio does not appear to contain a suitable clinical consultation. Please upload a doctor–patient recording."
      : "The recording could not be confirmed as a clinical consultation.";

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 border-b border-danger/30 bg-danger/5 px-6 py-4"
    >
      <div className="flex items-start gap-3">
        {rejected ? (
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
        ) : (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
        )}
        <div className="min-w-0">
          <p className="text-body-lg font-semibold text-text-primary">{title}</p>
          <p className="text-body text-text-primary">{message}</p>
          {!rejected && relevance?.reason && (
            <p className="mt-1 text-caption text-text-secondary">Why: {relevance.reason}</p>
          )}
          <p className="mt-1 text-caption text-text-secondary">
            No clinical notes were generated from this recording.
            {!rejected && " The transcript is kept for traceability."}
          </p>
        </div>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-2 pl-8">
          <Button size="sm" onClick={() => inputRef.current?.click()} loading={busy}>
            <Upload className="h-4 w-4" /> Upload corrected recording
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_AUDIO_TYPES}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onUploadCorrected(file);
            }}
          />
          {flagged && (
            <Button size="sm" variant="secondary" onClick={() => setConfirmOpen(true)}>
              This is a consultation — continue
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Continue with this recording?"
        description="You are confirming this recording is a real doctor–patient consultation. Notes will be generated from it. This confirmation is recorded in the audit log."
        confirmLabel="Yes, continue"
        loading={confirming}
        onConfirm={() => {
          onConfirmClinical();
          setConfirmOpen(false);
        }}
      />
    </div>
  );
}
