import { API_BASE_URL, API_VERSION_PREFIX } from "@/constants/api";
import { apiClient } from "@/lib/api-client";
import type { Appointment } from "@/types/appointment";
import type { PatientDocument } from "@/types/document";
import type {
  MedicalProfile,
  Patient,
  PatientCreatePayload,
  PatientUpdatePayload,
} from "@/types/patient";
import type { TimelineEvent } from "@/types/timeline";

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return search.toString();
}

// Super Admin reads are scoped to one chosen hospital via `hospital_id`
// (hospital staff never need it; the backend ignores it for them).
const scoped = (path: string, hospitalId?: string) =>
  hospitalId ? `${path}?${buildQuery({ hospital_id: hospitalId })}` : path;

export const patientService = {
  register: (payload: PatientCreatePayload) => apiClient.post<Patient>("/patients", payload),

  list: (params: {
    page: number;
    pageSize: number;
    search?: string;
    includeArchived?: boolean;
    hospitalId?: string;
  }) =>
    apiClient.getList<Patient>(
      `/patients?${buildQuery({
        page: params.page,
        pageSize: params.pageSize,
        search: params.search,
        include_archived: params.includeArchived,
        hospital_id: params.hospitalId,
      })}`,
    ),

  search: (q: string) => apiClient.get<Patient[]>(`/patients/search?${buildQuery({ q })}`),

  get: (id: string, hospitalId?: string) =>
    apiClient.get<Patient>(scoped(`/patients/${id}`, hospitalId)),

  update: (id: string, payload: PatientUpdatePayload) =>
    apiClient.patch<Patient>(`/patients/${id}`, payload),

  archive: (id: string) => apiClient.delete<Patient>(`/patients/${id}`),

  restore: (id: string) => apiClient.post<Patient>(`/patients/${id}/restore`),

  getMedicalProfile: (id: string, hospitalId?: string) =>
    apiClient.get<MedicalProfile | null>(scoped(`/patients/${id}/medical-profile`, hospitalId)),

  updateMedicalProfile: (id: string, payload: Partial<MedicalProfile>) =>
    apiClient.patch<MedicalProfile>(`/patients/${id}/medical-profile`, payload),

  getTimeline: (id: string, hospitalId?: string) =>
    apiClient.get<TimelineEvent[]>(scoped(`/patients/${id}/timeline`, hospitalId)),

  getAppointments: (id: string, hospitalId?: string) =>
    apiClient.get<Appointment[]>(scoped(`/patients/${id}/appointments`, hospitalId)),

  getDocuments: (id: string, hospitalId?: string, consultationId?: string) =>
    apiClient.get<PatientDocument[]>(
      scoped(
        `/patients/${id}/documents${consultationId ? `?consultation_id=${consultationId}` : ""}`,
        hospitalId,
      ),
    ),

  uploadDocument: (id: string, file: File, category?: string, consultationId?: string) => {
    const formData = new FormData();
    formData.append("file", file);
    if (category) formData.append("category", category);
    if (consultationId) formData.append("consultation_id", consultationId);
    return apiClient.postForm<PatientDocument>(`/patients/${id}/documents`, formData);
  },

  documentDownloadUrl: (patientId: string, documentId: string, hospitalId?: string) =>
    `${API_BASE_URL}${API_VERSION_PREFIX}${scoped(
      `/patients/${patientId}/documents/${documentId}/download`,
      hospitalId,
    )}`,
};
