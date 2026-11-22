"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiClientError } from "@/lib/api-client";
import { patientService } from "@/features/patients/services/patient.service";

// Supporting documents attached to one consultation (same Document table the patient
// profile uses, linked by consultation_id) — never a second documents store.
export function useConsultationDocuments(patientId: string | undefined, consultationId: string) {
  return useQuery({
    queryKey: ["consultations", consultationId, "documents"],
    queryFn: () => patientService.getDocuments(patientId as string, undefined, consultationId),
    enabled: !!patientId,
  });
}

export function useUploadConsultationDocument(patientId: string, consultationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, category }: { file: File; category?: string }) =>
      patientService.uploadDocument(patientId, file, category, consultationId),
    onSuccess: () => {
      toast.success("Document uploaded.");
      void queryClient.invalidateQueries({
        queryKey: ["consultations", consultationId, "documents"],
      });
    },
    onError: (error: unknown) =>
      toast.error(
        error instanceof ApiClientError && error.message
          ? error.message
          : "Unable to upload the document.",
      ),
  });
}
