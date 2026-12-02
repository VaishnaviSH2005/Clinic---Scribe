export type AppointmentStatus = "upcoming" | "checked_in" | "completed" | "cancelled" | "missed";

export type AppointmentType =
  "follow_up_consultation" | "report_review" | "investigation_review" | "general_review";

export const APPOINTMENT_TYPE_LABEL: Record<AppointmentType, string> = {
  follow_up_consultation: "Follow-up Consultation",
  report_review: "Report Review",
  investigation_review: "Investigation Review",
  general_review: "General Review",
};

export interface FollowUpPayload {
  scheduled_at: string;
  appointment_type: AppointmentType;
  instructions?: string;
  notes?: string;
}

export interface Appointment {
  id: string;
  hospital_id: string;
  patient_id: string;
  doctor_id: string;
  department_id: string;
  scheduled_at: string;
  status: AppointmentStatus;
  checked_in_at: string | null;
  appointment_type: AppointmentType | null;
  previous_consultation_id: string | null;
  instructions: string | null;
  notes: string | null;
  created_at: string;
}

export interface AppointmentCreatePayload {
  patient_id: string;
  doctor_id: string;
  department_id: string;
  scheduled_at: string;
  // true once the user confirmed booking a time that has already passed
  allow_past?: boolean;
}

export interface AppointmentReschedulePayload {
  scheduled_at: string;
  allow_past?: boolean;
}
