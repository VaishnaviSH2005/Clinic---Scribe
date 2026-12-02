"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Brain, FlaskConical, Info, Pencil, Play } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { RiskAssessment, RiskBand, RiskFeature, RiskState } from "@/types/risk";

import { useHeartRisk, useRunHeartRisk } from "../hooks/use-heart-risk";

const BAND_META: Record<RiskBand, { label: string; color: string; text: string }> = {
  low: { label: "Low", color: "#16A34A", text: "text-success" },
  moderate: { label: "Moderate", color: "#D97706", text: "text-warning" },
  high: { label: "High", color: "#DC2626", text: "text-danger" },
};

const TIER_LABEL = { good: "Good", moderate: "Moderate", limited: "Limited" } as const;

const SOURCE_LABEL: Record<string, string> = {
  patient_record: "Patient record",
  consultation: "From consultation",
  doctor_entered: "Entered by doctor",
};

// Band edges mirror BAND_LOW_MAX / BAND_HIGH_MIN in the backend spec.
const LOW_MAX = 0.35;
const HIGH_MIN = 0.65;

/* ----------------------------------------------------------------------- gauge */

const G = { cx: 100, cy: 92, r: 76 };
const pt = (f: number, r = G.r) => ({
  x: G.cx + r * Math.cos(Math.PI * (1 - f)),
  y: G.cy - r * Math.sin(Math.PI * (1 - f)),
});
const arc = (from: number, to: number) => {
  const a = pt(from);
  const b = pt(to);
  return `M ${a.x} ${a.y} A ${G.r} ${G.r} 0 0 1 ${b.x} ${b.y}`;
};

function BandGauge({ probability, band }: { probability: number; band: RiskBand }) {
  const tip = pt(Math.min(1, Math.max(0, probability)), G.r - 16);
  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 200 112"
        className="w-full max-w-[260px]"
        role="img"
        aria-label={`${BAND_META[band].label} risk band`}
      >
        <path d={arc(0, 1)} stroke="#E5E7EB" strokeWidth="16" fill="none" strokeLinecap="round" />
        {(
          [
            ["low", 0, LOW_MAX],
            ["moderate", LOW_MAX, HIGH_MIN],
            ["high", HIGH_MIN, 1],
          ] as const
        ).map(([b, from, to]) => (
          <path
            key={b}
            d={arc(from, to)}
            stroke={BAND_META[b].color}
            strokeOpacity={b === band ? 1 : 0.28}
            strokeWidth="16"
            fill="none"
          />
        ))}
        <line
          x1={G.cx}
          y1={G.cy}
          x2={tip.x}
          y2={tip.y}
          stroke="#111827"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx={G.cx} cy={G.cy} r="7" fill="#111827" />
      </svg>
      <p className={cn("-mt-1 text-h3", BAND_META[band].text)}>{BAND_META[band].label} risk band</p>
    </div>
  );
}

/* -------------------------------------------------------------- factors chart */

function FactorsChart({ result }: { result: RiskAssessment }) {
  const rows = result.contributions.slice(0, 8).map((c) => ({
    name: c.label,
    effect: Math.round(c.effect * 1000) / 10, // percentage points
  }));
  if (rows.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-body font-medium text-text-primary">What moved the estimate</p>
      <p className="mb-2 text-caption text-text-secondary">
        Change in the model score when each input is removed. Red raises the estimate, green lowers
        it.
      </p>
      <div style={{ height: Math.max(120, rows.length * 30 + 30) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
          >
            <CartesianGrid stroke="#E5E7EB" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 11 }} unit=" pts" />
            <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 12 }} />
            <ReferenceLine x={0} stroke="#9CA3AF" />
            <Tooltip formatter={(v: number) => [`${v > 0 ? "+" : ""}${v} points`, "Effect"]} />
            <Bar dataKey="effect" radius={3} barSize={14}>
              {rows.map((r) => (
                <Cell key={r.name} fill={r.effect >= 0 ? "#DC2626" : "#16A34A"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- inputs form */

function InputsDialog({
  open,
  onOpenChange,
  state,
  onRun,
  running,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: RiskState;
  onRun: (inputs: Record<string, number | null>) => void;
  running: boolean;
}) {
  const initial = (feature: RiskFeature): string => {
    const saved = state.latest?.inputs[feature.key];
    const filled = saved ?? state.prefill[feature.key]?.value;
    return filled === undefined ? "" : String(filled);
  };
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(state.features.map((f) => [f.key, initial(f)])),
  );
  const sourceOf = (key: string): string | null => {
    if (state.latest?.input_sources[key] === "doctor_entered") return "doctor_entered";
    return state.prefill[key]?.source ?? null;
  };
  const filledCount = Object.values(values).filter((v) => v !== "").length;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const payload: Record<string, number | null> = {};
    for (const feature of state.features) {
      const raw = values[feature.key] ?? "";
      payload[feature.key] = raw === "" ? null : Number(raw);
    }
    onRun(payload);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Heart risk inputs</DialogTitle>
          <DialogDescription>
            Fill in whatever you have. Every field is optional; the estimate is still produced and
            says how reliable it is for the inputs given.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {state.features.map((feature) => {
              const hint = state.hints[feature.key];
              const source = sourceOf(feature.key);
              return (
                <div key={feature.key} className="flex flex-col gap-1.5">
                  <Label htmlFor={`risk-${feature.key}`}>
                    {feature.label}
                    {feature.unit ? ` (${feature.unit})` : ""}
                  </Label>
                  {feature.kind === "choice" ? (
                    <Select
                      id={`risk-${feature.key}`}
                      value={values[feature.key]}
                      onChange={(e) => setValues((v) => ({ ...v, [feature.key]: e.target.value }))}
                    >
                      <option value="">Not known</option>
                      {feature.choices.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      id={`risk-${feature.key}`}
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min={feature.minimum ?? undefined}
                      max={feature.maximum ?? undefined}
                      placeholder="Not known"
                      value={values[feature.key]}
                      onChange={(e) => setValues((v) => ({ ...v, [feature.key]: e.target.value }))}
                    />
                  )}
                  <p className="text-caption text-text-secondary">
                    {hint ?? feature.help}
                    {source === "consultation" && values[feature.key] !== "" && (
                      <span className="ml-1 font-medium text-primary">
                        · {SOURCE_LABEL[source]}
                      </span>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
            <span className="text-caption text-text-secondary">
              {filledCount} of {state.features.length} inputs provided
            </span>
            <Button type="submit" loading={running} disabled={filledCount < 2}>
              <Play className="h-4 w-4" /> Run assessment
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------------ card */

export function HeartRiskCard({ consultationId }: { consultationId: string }) {
  const { data: state, isLoading, isError } = useHeartRisk(consultationId);
  const run = useRunHeartRisk(consultationId);
  const [dialogOpen, setDialogOpen] = useState(false);

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !state) {
    return (
      <Card>
        <CardContent className="py-6 text-body text-text-secondary">
          The risk model is unavailable right now.
        </CardContent>
      </Card>
    );
  }

  const result = state.latest;
  const evidence = result?.band_evidence;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-body-lg">
            <Brain className="h-5 w-5 text-primary" /> {state.title}
          </CardTitle>
          <p className="mt-1 text-caption text-text-secondary">
            Random Forest trained on the UCI Heart Disease dataset ({state.model.data_rows}{" "}
            patients). Decision support only, not a diagnosis.
          </p>
        </div>
        {!state.read_only && (
          <Button variant={result ? "secondary" : "primary"} onClick={() => setDialogOpen(true)}>
            {result ? (
              <>
                <Pencil className="h-4 w-4" /> Edit inputs &amp; re-run
              </>
            ) : (
              <>
                <Play className="h-4 w-4" /> Run risk assessment
              </>
            )}
          </Button>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {!result ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border p-8 text-center">
            <FlaskConical className="h-8 w-8 text-text-secondary" />
            <p className="text-body text-text-primary">No risk assessment has been run yet.</p>
            <p className="max-w-md text-caption text-text-secondary">
              {state.read_only
                ? "This consultation is approved, so no assessment was recorded."
                : "Age and sex are filled in from the patient record. Add whatever else you know; missing values are allowed."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="flex flex-col items-center gap-3 lg:col-span-2">
                <BandGauge probability={result.probability} band={result.band} />
                <div className="grid w-full grid-cols-2 gap-3 text-center">
                  <div className="rounded-lg border border-border p-3">
                    <p className="text-h4 text-text-primary">
                      {Math.round(result.probability * 100)}%
                    </p>
                    <p className="text-caption text-text-secondary">Model score</p>
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <p className="text-h4 text-text-primary">
                      {evidence?.observed_disease_rate != null
                        ? `${Math.round(evidence.observed_disease_rate * 100)}%`
                        : "—"}
                    </p>
                    <p className="text-caption text-text-secondary">
                      had heart disease in validation (this band, n={evidence?.n})
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Badge
                    variant={
                      result.reliability.tier === "good"
                        ? "success"
                        : result.reliability.tier === "moderate"
                          ? "warning"
                          : "danger"
                    }
                  >
                    Reliability: {TIER_LABEL[result.reliability.tier]} (AUC{" "}
                    {result.reliability.cv_roc_auc.toFixed(2)})
                  </Badge>
                  <Badge variant="outline">
                    {result.inputs_used} of {result.inputs_total} inputs
                  </Badge>
                </div>
              </div>
              <div className="lg:col-span-3">
                <FactorsChart result={result} />
              </div>
            </div>

            {result.warnings.length > 0 && (
              <ul className="flex flex-col gap-1.5 rounded-md border border-warning/40 bg-warning/5 p-3 text-caption text-text-primary">
                {result.warnings.map((w) => (
                  <li key={w} className="flex gap-2">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> {w}
                  </li>
                ))}
              </ul>
            )}

            <div>
              <p className="mb-2 text-caption font-medium text-text-secondary">Inputs used</p>
              <div className="flex flex-wrap gap-1.5">
                {state.features
                  .filter((f) => result.inputs[f.key] !== undefined)
                  .map((f) => {
                    const value = result.inputs[f.key];
                    const shown =
                      f.kind === "choice"
                        ? (f.choices.find((c) => c.code === value)?.label ?? String(value))
                        : `${value}${f.unit ? ` ${f.unit}` : ""}`;
                    return (
                      <Badge
                        key={f.key}
                        variant="outline"
                        title={SOURCE_LABEL[result.input_sources[f.key] ?? ""]}
                      >
                        {f.label}: {shown}
                      </Badge>
                    );
                  })}
              </div>
              <p className="mt-2 text-caption text-text-secondary">
                Assessed {new Date(result.created_at).toLocaleString()} · model{" "}
                {result.model_version}
                {state.history_count > 1 ? ` · ${state.history_count} runs on record` : ""}
              </p>
            </div>
          </>
        )}

        <details className="rounded-md border border-border p-3 text-caption text-text-secondary">
          <summary className="cursor-pointer font-medium text-text-primary">
            About this model and its limits
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <p>
              Validated by repeated cross-validation. Discrimination (ROC-AUC):{" "}
              {state.model.cv_roc_auc_all_inputs.toFixed(2)} with all inputs,{" "}
              {state.model.cv_roc_auc_half_missing.toFixed(2)} with half of them missing,{" "}
              {state.model.cv_roc_auc_basic_only.toFixed(2)} with only age, sex and blood pressure.
            </p>
            <ul className="list-disc pl-5">
              {state.model.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        </details>
      </CardContent>

      {dialogOpen && (
        <InputsDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          state={state}
          running={run.isPending}
          onRun={(inputs) => run.mutate(inputs, { onSuccess: () => setDialogOpen(false) })}
        />
      )}
    </Card>
  );
}
