"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiClientError, apiClient } from "@/lib/api-client";
import type { RiskAssessment, RiskState } from "@/types/risk";

const key = (consultationId: string) => ["consultations", consultationId, "risk"];

export function useHeartRisk(consultationId: string) {
  return useQuery({
    queryKey: key(consultationId),
    queryFn: () => apiClient.get<RiskState>(`/consultations/${consultationId}/risk`),
    refetchOnWindowFocus: false,
  });
}

export function useRunHeartRisk(consultationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inputs: Record<string, number | null>) =>
      apiClient.post<RiskAssessment>(`/consultations/${consultationId}/risk`, { inputs }),
    onSuccess: () => {
      toast.success("Risk assessment saved.");
      void queryClient.invalidateQueries({ queryKey: key(consultationId) });
    },
    onError: (error: unknown) =>
      toast.error(
        error instanceof ApiClientError && error.message
          ? error.message
          : "Unable to run the risk assessment.",
      ),
  });
}
