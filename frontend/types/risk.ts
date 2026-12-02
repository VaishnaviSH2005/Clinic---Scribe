export interface RiskChoice {
  code: number;
  label: string;
}

export interface RiskFeature {
  key: string;
  label: string;
  unit: string | null;
  kind: "number" | "choice";
  minimum: number | null;
  maximum: number | null;
  choices: RiskChoice[];
  help: string;
}

export interface RiskPrefill {
  value: number;
  source: "patient_record" | "consultation";
}

export interface RiskContribution {
  key: string;
  label: string;
  value: number;
  effect: number;
}

export type RiskBand = "low" | "moderate" | "high";

export interface RiskAssessment {
  id: string;
  disease: string;
  model_version: string;
  inputs: Record<string, number>;
  input_sources: Record<string, "patient_record" | "consultation" | "doctor_entered">;
  probability: number;
  band: RiskBand;
  inputs_used: number;
  inputs_total: number;
  contributions: RiskContribution[];
  reliability: { tier: "good" | "moderate" | "limited"; cv_roc_auc: number; cv_roc_auc_sd: number };
  band_evidence: { n: number; observed_disease_rate: number | null };
  warnings: string[];
  created_at: string;
}

export interface RiskModelInfo {
  name: string;
  trained_at: string;
  data_name: string;
  data_rows: number;
  cv_roc_auc_all_inputs: number;
  cv_roc_auc_half_missing: number;
  cv_roc_auc_basic_only: number;
  limitations: string[];
}

export interface RiskState {
  disease: string;
  title: string;
  features: RiskFeature[];
  prefill: Record<string, RiskPrefill>;
  hints: Record<string, string>;
  latest: RiskAssessment | null;
  history_count: number;
  read_only: boolean;
  model: RiskModelInfo;
}
