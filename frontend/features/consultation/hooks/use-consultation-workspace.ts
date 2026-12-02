"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ROUTES } from "@/constants/routes";
import { ApiClientError } from "@/lib/api-client";
import type { AiRetryStage, SoapEditPayload, SummaryEditPayload } from "@/types/ai";
import type {
  ConsultationStatus,
  ConsultationUpdatePayload,
  ConsultationWorkspace,
} from "@/types/consultation";

import { consultationService } from "../services/consultation.service";

const AI_PROCESSING_POLL_MS = 4000;

export function useConsultationWorkspace(id: string) {
  const query = useQuery({
    queryKey: ["consultations", id],
    queryFn: () => consultationService.getWorkspace(id),
    enabled: !!id,
    refetchOnWindowFocus: false,
    // Poll every 4 s while AI is running; stops automatically once the status
    // changes to pending_review, approved, or any non-processing state (Ch10.14).
    refetchInterval: (q) => {
      const data = q.state.data as ConsultationWorkspace | undefined;
      return data?.consultation.status === "ai_processing" ? AI_PROCESSING_POLL_MS : false;
    },
  });

  // Detect the ai_processing → pending_review transition and toast once so the
  // doctor knows AI has finished without having to watch the panel actively.
  const prevStatus = useRef<ConsultationStatus | null>(null);
  useEffect(() => {
    const status = query.data?.consultation.status ?? null;
    if (prevStatus.current === "ai_processing" && status === "pending_review") {
      toast.success("AI processing complete. The consultation is ready for your review.");
    }
    prevStatus.current = status;
  }, [query.data?.consultation.status]);

  return query;
}

function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message || fallback;
  return fallback;
}

export function useConsultationActions(id: string) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["consultations", id] });

  const updateNotes = useMutation({
    mutationFn: (payload: ConsultationUpdatePayload) => consultationService.update(id, payload),
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to save changes.")),
  });

  const pause = useMutation({
    mutationFn: () => consultationService.pause(id),
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to pause recording.")),
  });

  const resume = useMutation({
    mutationFn: () => consultationService.resume(id),
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to resume recording.")),
  });

  const saveDraft = useMutation({
    mutationFn: () => consultationService.saveDraft(id),
    onSuccess: () => {
      toast.success("Consultation saved as draft.");
      void invalidate();
      router.push(ROUTES.consultations);
    },
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to save draft.")),
  });

  const stop = useMutation({
    mutationFn: ({
      audioBlob,
      durationSeconds,
    }: {
      audioBlob: Blob | null;
      durationSeconds: number;
    }) => consultationService.stop(id, audioBlob, durationSeconds),
    onSuccess: (_data, variables) => {
      // If audio was captured the consultation moves to ai_processing, not
      // pending_review — "ready for review" is only true without audio.
      const message = variables.audioBlob
        ? "Recording submitted. AI processing has started."
        : "Recording stopped. Consultation is ready for review.";
      toast.success(message);
      void invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to stop recording.")),
  });

  const approve = useMutation({
    mutationFn: () => consultationService.approve(id),
    onSuccess: () => {
      toast.success("Consultation approved successfully.");
      void invalidate();
      router.push(ROUTES.consultations);
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, "Unable to approve consultation.")),
  });

  const cancel = useMutation({
    mutationFn: () => consultationService.cancel(id),
    onSuccess: () => {
      toast.success("Consultation cancelled.");
      router.push(ROUTES.consultations);
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, "Unable to cancel consultation.")),
  });

  const saveTranslation = useMutation({
    mutationFn: (segments: { i: number; text: string }[]) =>
      consultationService.saveTranslation(id, segments),
    onSuccess: () => {
      toast.success("Translation saved.");
      void invalidate();
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, "Unable to save the translation.")),
  });

  const confirmTranslation = useMutation({
    mutationFn: () => consultationService.confirmTranslation(id),
    onSuccess: () => {
      toast.success("Translation confirmed. Generating clinical notes.");
      void invalidate();
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, "Unable to confirm the translation.")),
  });

  const confirmClinical = useMutation({
    mutationFn: () => consultationService.confirmClinical(id),
    onSuccess: () => {
      toast.success("Processing resumed on your confirmation.");
      void invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to resume processing.")),
  });

  const retryStage = useMutation({
    mutationFn: (stage: AiRetryStage) => consultationService.retryStage(id, stage),
    onSuccess: () => {
      toast.success("Regeneration started.");
      void invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to start regeneration.")),
  });

  const updateSoap = useMutation({
    mutationFn: (payload: SoapEditPayload) => consultationService.updateSoap(id, payload),
    onSuccess: () => {
      toast.success("SOAP note saved.");
      void invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, "Unable to save SOAP note.")),
  });

  const updateSummary = useMutation({
    mutationFn: (payload: SummaryEditPayload) => consultationService.updateSummary(id, payload),
    onSuccess: () => {
      toast.success("Clinical summary saved.");
      void invalidate();
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, "Unable to save clinical summary.")),
  });

  return {
    updateNotes,
    pause,
    resume,
    saveDraft,
    stop,
    approve,
    cancel,
    retryStage,
    confirmClinical,
    saveTranslation,
    confirmTranslation,
    updateSoap,
    updateSummary,
  };
}
