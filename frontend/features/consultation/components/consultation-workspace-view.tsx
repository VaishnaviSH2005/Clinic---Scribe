"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";

import { ConfirmDialog } from "@/components/dialogs/confirm-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

import { useAudioRecorder } from "../hooks/use-audio-recorder";
import { useLiveCaptions } from "../hooks/use-live-captions";
import {
  useConsultationActions,
  useConsultationWorkspace,
} from "../hooks/use-consultation-workspace";
import { TranslationReview } from "./translation-review";
import { AudioGateBanner } from "./audio-gate-banner";
import { ConsultationDocumentsPanel } from "./consultation-documents-panel";
import { ConsultationStepper } from "./consultation-stepper";
import { ConsultationHeader } from "./consultation-header";
import { ConsultationNotesPanel } from "./consultation-notes-panel";
import { ConsultationToolbar } from "./consultation-toolbar";
import { PatientContextPanel } from "./patient-context-panel";
import { RecordingStatusCard } from "./recording-status-card";
import { TranscriptPanel } from "./transcript-panel";

function getAudioDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(file);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    audio.src = url;
  });
}

export function ConsultationWorkspaceView({ consultationId }: { consultationId: string }) {
  const { data, isLoading, isError } = useConsultationWorkspace(consultationId);
  const actions = useConsultationActions(consultationId);
  const router = useRouter();
  // Live captions are a best-effort side channel fed from the recorder's microphone tap;
  // recording and the accurate post-Stop transcript never depend on them.
  const live = useLiveCaptions(consultationId);
  const isKannada = data?.consultation.language === "kn";
  const recorder = useAudioRecorder({ onPcm: live.pushAudio });
  const { connect: connectLive, disconnect: disconnectLive } = live;
  const previousRecorderStatus = useRef(recorder.status);
  useEffect(() => {
    const previous = previousRecorderStatus.current;
    previousRecorderStatus.current = recorder.status;
    if (
      recorder.status === "recording" &&
      previous !== "paused" &&
      previous !== "recording" &&
      !isKannada
    ) {
      connectLive();
    } else if (
      ["stopped", "idle", "error"].includes(recorder.status) &&
      previous !== recorder.status
    ) {
      disconnectLive();
    }
  }, [recorder.status, connectLive, disconnectLive, isKannada]);
  const [cancelOpen, setCancelOpen] = useState(false);

  const isBusy =
    actions.pause.isPending ||
    actions.resume.isPending ||
    actions.stop.isPending ||
    actions.saveDraft.isPending ||
    actions.cancel.isPending;

  if (isLoading) {
    return (
      <div className="flex h-full flex-col gap-4 p-6">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <AlertTriangle className="h-6 w-6 text-danger" />
            <p className="text-body-lg font-medium text-text-primary">Consultation not found</p>
            <p className="text-body text-text-secondary">
              This consultation could not be located, or you do not have access to it.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { consultation, transcript, patient, ai_status } = data;
  const isReadOnly = consultation.status === "approved" || consultation.status === "pending_review";
  const hasTranscript = (transcript.cleaned_transcript ?? transcript.raw_transcript).length > 0;
  const gateStopped = [
    "audio_rejected",
    "needs_review",
    "non_clinical",
    "verify_translation",
  ].includes(ai_status.stage);
  // A recording the audio gate stopped has no clinical results: View Results stays locked.
  const canViewResults = (hasTranscript || isReadOnly) && !gateStopped;
  const isAiProcessing = consultation.status === "ai_processing";

  const handleStartRecording = async () => {
    if (consultation.status === "draft") {
      await actions.resume.mutateAsync();
    }
    await recorder.start();
  };

  const handlePause = () => {
    recorder.pause();
    actions.pause.mutate();
  };

  const handleResume = () => {
    recorder.resume();
    actions.resume.mutate();
  };

  const handleStop = async () => {
    const blob = await recorder.stop();
    await actions.stop.mutateAsync({ audioBlob: blob, durationSeconds: recorder.elapsedSeconds });
  };

  const handleUploadRecording = async (file: File) => {
    if (consultation.status === "draft") {
      await actions.resume.mutateAsync();
    }
    const durationSeconds = await getAudioDurationSeconds(file);
    await actions.stop.mutateAsync({ audioBlob: file, durationSeconds });
  };

  const handleSaveDraft = async () => {
    if (recorder.status === "recording" || recorder.status === "paused") {
      const blob = await recorder.stop();
      await actions.stop.mutateAsync({ audioBlob: blob, durationSeconds: recorder.elapsedSeconds });
    }
    await actions.saveDraft.mutateAsync();
  };

  return (
    <div className="flex h-full flex-col">
      <ConsultationHeader consultation={consultation} patient={patient} />

      {recorder.errorMessage && (
        <div className="flex items-center gap-2 bg-danger/10 px-6 py-2 text-body text-danger">
          <AlertTriangle className="h-4 w-4" /> {recorder.errorMessage}
        </div>
      )}

      <AudioGateBanner
        aiStatus={ai_status}
        transcript={transcript}
        readOnly={consultation.status === "approved"}
        busy={actions.stop.isPending}
        onUploadCorrected={(file) => void handleUploadRecording(file)}
        onConfirmClinical={() => actions.confirmClinical.mutate()}
        confirming={actions.confirmClinical.isPending}
      />

      {isAiProcessing && (
        <div className="flex items-center gap-2 border-b border-border bg-surface px-6 py-2 text-body text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Audio is being validated and transcribed. &ldquo;View Results&rdquo; unlocks when the
          transcript is ready.
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <PatientContextPanel patient={patient} />

        <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
          <ConsultationStepper
            hasAudio={!!transcript.audio_file_url}
            hasTranscript={hasTranscript}
            processing={isAiProcessing}
          />
          <RecordingStatusCard
            status={recorder.status}
            elapsedSeconds={recorder.elapsedSeconds}
            audioLevel={recorder.audioLevel}
          />
          {ai_status.stage === "verify_translation" && (
            <TranslationReview
              original={transcript.raw_transcript}
              translated={transcript.english_transcript ?? []}
              edited={!!transcript.translation_review?.edited}
              saving={actions.saveTranslation.isPending}
              confirming={actions.confirmTranslation.isPending}
              onSave={(segments) => actions.saveTranslation.mutate(segments)}
              onConfirm={() => actions.confirmTranslation.mutate()}
            />
          )}
          <TranscriptPanel
            transcript={transcript}
            language={consultation.language}
            recorderStatus={recorder.status}
            aiStatus={ai_status}
            liveCaptions={live.captions}
            liveState={live.state}
          />
          <ConsultationDocumentsPanel
            patientId={patient.id}
            consultationId={consultation.id}
            readOnly={consultation.status === "approved"}
          />
          <ConsultationNotesPanel consultation={consultation} readOnly={isReadOnly} />
        </main>
      </div>

      <ConsultationToolbar
        consultationStatus={consultation.status}
        recorderStatus={recorder.status}
        isBusy={isBusy}
        onStartRecording={() => void handleStartRecording()}
        onPause={handlePause}
        onResume={handleResume}
        onStop={() => void handleStop()}
        onUploadRecording={(file) => void handleUploadRecording(file)}
        onSaveDraft={() => void handleSaveDraft()}
        canViewResults={canViewResults}
        onViewResults={() => router.push(`/consultations/${consultationId}/results`)}
        onCancel={() => setCancelOpen(true)}
      />

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel consultation?"
        description="This consultation will be discarded. This cannot be undone."
        confirmLabel="Cancel consultation"
        danger
        loading={actions.cancel.isPending}
        onConfirm={() => actions.cancel.mutate()}
      />
    </div>
  );
}
