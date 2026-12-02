"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiClientError, apiClient } from "@/lib/api-client";
import type { Appointment, FollowUpPayload } from "@/types/appointment";

const key = (consultationId: string) => ["consultations", consultationId, "follow-ups"];

export function useFollowUps(consultationId: string) {
  return useQuery({
    queryKey: key(consultationId),
    queryFn: () => apiClient.get<Appointment[]>(`/consultations/${consultationId}/follow-ups`),
  });
}

export function useScheduleFollowUp(consultationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FollowUpPayload) =>
      apiClient.post<Appointment>(`/consultations/${consultationId}/follow-ups`, payload),
    // The success toast only appears once the server has confirmed the appointment was saved.
    onSuccess: () => {
      toast.success("Follow-up scheduled.");
      void queryClient.invalidateQueries({ queryKey: key(consultationId) });
      void queryClient.invalidateQueries({ queryKey: ["appointments"] });
    },
    onError: (error: unknown) => {
      if (error instanceof ApiClientError && error.errorCode === "DOCTOR_UNAVAILABLE") {
        toast.error("You already have an appointment at that time. Choose another time.");
      } else {
        toast.error(
          error instanceof ApiClientError && error.message
            ? error.message
            : "Unable to schedule the follow-up.",
        );
      }
    },
  });
}

export function useFollowUpActions(consultationId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: key(consultationId) });
    void queryClient.invalidateQueries({ queryKey: ["appointments"] });
  };
  const fail = (error: unknown) =>
    toast.error(
      error instanceof ApiClientError && error.message ? error.message : "Update failed.",
    );
  const cancel = useMutation({
    mutationFn: (id: string) => apiClient.patch<Appointment>(`/appointments/${id}/cancel`),
    onSuccess: () => {
      toast.success("Follow-up cancelled.");
      refresh();
    },
    onError: fail,
  });
  const reschedule = useMutation({
    mutationFn: ({ id, scheduledAt }: { id: string; scheduledAt: string }) =>
      apiClient.patch<Appointment>(`/appointments/${id}`, { scheduled_at: scheduledAt }),
    onSuccess: () => {
      toast.success("Follow-up rescheduled.");
      refresh();
    },
    onError: fail,
  });
  const complete = useMutation({
    mutationFn: (id: string) => apiClient.patch<Appointment>(`/appointments/${id}/complete`),
    onSuccess: () => {
      toast.success("Follow-up completed.");
      refresh();
    },
    onError: fail,
  });
  const noShow = useMutation({
    mutationFn: (id: string) => apiClient.patch<Appointment>(`/appointments/${id}/no-show`),
    onSuccess: () => {
      toast.success("Marked as a no-show.");
      refresh();
    },
    onError: fail,
  });
  return { cancel, reschedule, complete, noShow };
}
