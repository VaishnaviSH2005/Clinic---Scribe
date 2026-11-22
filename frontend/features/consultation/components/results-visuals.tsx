"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Check,
  FileText,
  Mic,
  Pill,
  Sparkles,
  Stethoscope,
  X,
  type LucideIcon,
} from "lucide-react";

import { Stagger, StaggerItem } from "@/components/motion/primitives";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AiEntities, AiRecommendation, ConfidenceLevel } from "@/types/ai";
import type { VitalsHistoryPoint } from "@/types/consultation";

// Every figure drawn here is derived from data stored for this consultation or this
// patient. Nothing is estimated, scored or interpolated; missing data shows an empty state.

// Theme tokens (tailwind.config.ts) — recharts needs raw values.
const C = {
  primary: "#1E3A8A",
  secondary: "#2563EB",
  accent: "#0F766E",
  success: "#16A34A",
  warning: "#D97706",
  danger: "#DC2626",
  muted: "#9CA3AF",
  grid: "#E5E7EB",
};

function ChartCard({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("h-full", className)}>
      <CardHeader>
        <CardTitle className="text-body-lg">{title}</CardTitle>
        {subtitle && <p className="text-caption text-text-secondary">{subtitle}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function EmptyChart({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[140px] items-center justify-center rounded-md border border-dashed border-border p-4 text-center text-caption text-text-secondary">
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ stat tiles */

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "danger" | "success";
}

function StatTile({ icon: Icon, label, value, hint, tone = "default" }: StatTileProps) {
  return (
    <Card className="h-full">
      <CardContent className="flex items-center gap-3 pt-6">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
            tone === "danger" && "bg-danger/10 text-danger",
            tone === "success" && "bg-success/10 text-success",
            tone === "default" && "bg-primary/10 text-primary",
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-h4 leading-none text-text-primary">{value}</p>
          <p className="mt-1 text-caption leading-tight text-text-secondary">{label}</p>
          {hint && <p className="text-caption leading-tight text-text-secondary">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ResultsStatTiles({
  entities,
  recommendations,
  documentCount,
  audioSeconds,
}: {
  entities: AiEntities | null;
  recommendations: AiRecommendation[];
  documentCount: number;
  audioSeconds: number | null;
}) {
  const symptoms = (entities?.symptoms ?? []).filter((s) => !s.negated).length;
  const denied = (entities?.symptoms ?? []).filter((s) => s.negated).length;
  const meds = (entities?.medications ?? []).filter((m) => !m.negated).length;
  return (
    <Stagger className="grid grid-cols-2 gap-4 lg:grid-cols-5">
      <StaggerItem>
        <StatTile
          icon={Stethoscope}
          label="Symptoms reported"
          value={symptoms}
          hint={denied ? `${denied} denied` : undefined}
        />
      </StaggerItem>
      <StaggerItem>
        <StatTile icon={Pill} label="Medications mentioned" value={meds} />
      </StaggerItem>
      <StaggerItem>
        <StatTile icon={Sparkles} label="AI suggestions generated" value={recommendations.length} />
      </StaggerItem>
      <StaggerItem>
        <StatTile icon={FileText} label="Documents attached" value={documentCount} />
      </StaggerItem>
      <StaggerItem>
        <StatTile icon={Mic} label="Recording length" value={formatDuration(audioSeconds)} />
      </StaggerItem>
    </Stagger>
  );
}

/* -------------------------------------------------------------- severity donut */

const SEVERITY_META: { key: string; label: string; color: string }[] = [
  { key: "severe", label: "Severe", color: C.danger },
  { key: "moderate", label: "Moderate", color: C.warning },
  { key: "mild", label: "Mild", color: C.accent },
  { key: "unspecified", label: "Not stated", color: C.muted },
];

export function SymptomSeverityChart({ entities }: { entities: AiEntities | null }) {
  const reported = (entities?.symptoms ?? []).filter((s) => !s.negated);
  const data = SEVERITY_META.map((meta) => ({
    ...meta,
    value: reported.filter((s) => (s.severity ?? "unspecified") === meta.key).length,
  })).filter((d) => d.value > 0);

  return (
    <ChartCard
      title="Symptom severity"
      subtitle="Counts of reported symptoms by the severity wording used in the conversation"
    >
      {reported.length === 0 ? (
        <EmptyChart>No symptoms were extracted from this consultation.</EmptyChart>
      ) : (
        <div className="flex items-center gap-4">
          <div className="relative h-40 w-40 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                  stroke="none"
                >
                  {data.map((d) => (
                    <Cell key={d.key} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-h4 text-text-primary">{reported.length}</span>
              <span className="text-caption text-text-secondary">
                {reported.length === 1 ? "symptom" : "symptoms"}
              </span>
            </div>
          </div>
          <ul className="flex min-w-0 flex-1 flex-col gap-2">
            {data.map((d) => (
              <li key={d.key} className="flex items-center gap-2 text-body">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: d.color }}
                />
                <span className="flex-1 truncate text-text-primary">{d.label}</span>
                <span className="font-medium text-text-primary">{d.value}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------ vitals range bars */

type Tone = "low" | "normal" | "high";
interface Zone {
  from: number;
  to: number;
  tone: Tone;
}
interface VitalSpec {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  zones: Zone[];
  /** Reads the single number plotted on the bar from the stored string. */
  parse: (raw: string) => number | null;
  display?: (raw: string) => string;
  reference: string;
}

const num = (raw: string): number | null => {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : null;
};

// Typical adult reference ranges, shown for orientation only. They are general adult
// values (AHA categories for blood pressure) and are not adjusted for the patient.
const VITAL_SPECS: VitalSpec[] = [
  {
    key: "blood_pressure",
    label: "Blood pressure (systolic)",
    unit: "mmHg",
    min: 70,
    max: 200,
    zones: [
      { from: 70, to: 90, tone: "low" },
      { from: 90, to: 120, tone: "normal" },
      { from: 120, to: 200, tone: "high" },
    ],
    parse: (raw) => num(raw.split("/")[0] ?? ""),
    display: (raw) => `${raw} mmHg`,
    reference: "Typical adult: 90–119 / 60–79",
  },
  {
    key: "pulse",
    label: "Heart rate",
    unit: "bpm",
    min: 30,
    max: 160,
    zones: [
      { from: 30, to: 60, tone: "low" },
      { from: 60, to: 100, tone: "normal" },
      { from: 100, to: 160, tone: "high" },
    ],
    parse: num,
    reference: "Typical adult resting: 60–100 bpm",
  },
  {
    key: "spo2",
    label: "Oxygen saturation",
    unit: "%",
    min: 80,
    max: 100,
    zones: [
      { from: 80, to: 95, tone: "low" },
      { from: 95, to: 100, tone: "normal" },
    ],
    parse: num,
    reference: "Typical adult: 95–100 %",
  },
  {
    key: "temperature",
    label: "Temperature",
    unit: "°C",
    min: 34,
    max: 41,
    zones: [
      { from: 34, to: 36.1, tone: "low" },
      { from: 36.1, to: 37.3, tone: "normal" },
      { from: 37.3, to: 41, tone: "high" },
    ],
    // Values above 45 can only be Fahrenheit.
    parse: (raw) => {
      const n = num(raw);
      return n === null ? null : n > 45 ? Math.round((((n - 32) * 5) / 9) * 10) / 10 : n;
    },
    display: (raw) => {
      const n = num(raw);
      return n !== null && n > 45 ? `${raw} °F` : `${raw} °C`;
    },
    reference: "Typical adult: 36.1–37.2 °C",
  },
  {
    key: "respiratory_rate",
    label: "Respiratory rate",
    unit: "/min",
    min: 6,
    max: 40,
    zones: [
      { from: 6, to: 12, tone: "low" },
      { from: 12, to: 20, tone: "normal" },
      { from: 20, to: 40, tone: "high" },
    ],
    parse: num,
    reference: "Typical adult: 12–20 /min",
  },
];

const TONE_COLOR: Record<Tone, string> = { low: C.secondary, normal: C.success, high: C.danger };
const TONE_LABEL: Record<Tone, { text: string; className: string }> = {
  low: { text: "Below typical range", className: "text-secondary" },
  normal: { text: "Within typical range", className: "text-success" },
  high: { text: "Above typical range", className: "text-danger" },
};

// Semicircle gauge geometry: fraction 0 -> left end, 1 -> right end of the arc.
const G = { cx: 70, cy: 66, r: 52 };
const point = (fraction: number, radius = G.r) => {
  const angle = Math.PI * (1 - fraction);
  return { x: G.cx + radius * Math.cos(angle), y: G.cy - radius * Math.sin(angle) };
};
const arcPath = (from: number, to: number) => {
  const a = point(from);
  const b = point(to);
  return `M ${a.x} ${a.y} A ${G.r} ${G.r} 0 0 1 ${b.x} ${b.y}`;
};

function VitalGauge({ spec, raw }: { spec: VitalSpec; raw: string }) {
  const value = spec.parse(raw);
  if (value === null) return null;
  const span = spec.max - spec.min;
  const fraction = (v: number) => Math.min(1, Math.max(0, (v - spec.min) / span));
  // Off-scale values fall outside every zone: below the scale is "low", above is "high".
  const zone = spec.zones.find((z) => value >= z.from && value < z.to);
  const tone: Tone = zone ? zone.tone : value < spec.min ? "low" : "high";
  const tip = point(fraction(value), G.r - 12);
  return (
    <div className="flex flex-col items-center rounded-xl border border-border bg-surface p-3">
      <svg
        viewBox="0 0 140 84"
        className="w-full max-w-[200px]"
        role="img"
        aria-label={`${spec.label}: ${raw}`}
      >
        <path
          d={arcPath(0, 1)}
          stroke="#E5E7EB"
          strokeWidth="12"
          fill="none"
          strokeLinecap="round"
        />
        {spec.zones.map((z) => (
          <path
            key={`${z.from}-${z.tone}`}
            d={arcPath(fraction(z.from), fraction(z.to))}
            stroke={TONE_COLOR[z.tone]}
            strokeOpacity={z.tone === tone ? 1 : 0.35}
            strokeWidth="12"
            fill="none"
          />
        ))}
        <line
          x1={G.cx}
          y1={G.cy}
          x2={tip.x}
          y2={tip.y}
          stroke="#111827"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={G.cx} cy={G.cy} r="5" fill="#111827" />
      </svg>
      <p className="-mt-1 text-h5 text-text-primary">
        {spec.display ? spec.display(raw) : `${raw} ${spec.unit}`}
      </p>
      <p className="text-body text-text-primary">{spec.label}</p>
      <p className={cn("text-caption font-medium", TONE_LABEL[tone].className)}>
        {TONE_LABEL[tone].text}
      </p>
      <p className="text-center text-caption text-text-secondary">{spec.reference}</p>
    </div>
  );
}

export function VitalsRangeChart({ entities }: { entities: AiEntities | null }) {
  const vitals = (entities?.vitals ?? {}) as Record<string, string | undefined>;
  const present = VITAL_SPECS.filter((s) => !!vitals[s.key]);
  return (
    <ChartCard
      title="Vitals against typical ranges"
      subtitle="Only vitals stated in the consultation. Reference ranges are general adult values for orientation, not a diagnosis."
    >
      {present.length === 0 ? (
        <EmptyChart>No vitals were stated in this consultation.</EmptyChart>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {present.map((spec) => (
            <VitalGauge key={spec.key} spec={spec} raw={vitals[spec.key] as string} />
          ))}
        </div>
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------- vitals trend chart */

interface TrendRow {
  label: string;
  [series: string]: number | string | null;
}

function toTrend(
  history: VitalsHistoryPoint[],
  pick: (vitals: Record<string, string>) => Record<string, number | null>,
): TrendRow[] {
  return history.map((point) => ({
    label: new Date(point.recorded_at).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
    }),
    ...pick(point.vitals),
  }));
}

const TREND_SPECS: {
  key: string;
  title: string;
  unit: string;
  series: { name: string; color: string }[];
  pick: (vitals: Record<string, string>) => Record<string, number | null>;
  has: (vitals: Record<string, string>) => boolean;
}[] = [
  {
    key: "blood_pressure",
    title: "Blood pressure",
    unit: "mmHg",
    series: [
      { name: "Systolic", color: C.primary },
      { name: "Diastolic", color: C.secondary },
    ],
    has: (v) => !!v.blood_pressure,
    pick: (v) => {
      const [sys, dia] = (v.blood_pressure ?? "").split("/");
      return { Systolic: num(sys ?? ""), Diastolic: num(dia ?? "") };
    },
  },
  {
    key: "pulse",
    title: "Heart rate",
    unit: "bpm",
    series: [{ name: "Heart rate", color: C.danger }],
    has: (v) => !!v.pulse,
    pick: (v) => ({ "Heart rate": num(v.pulse ?? "") }),
  },
  {
    key: "spo2",
    title: "Oxygen saturation",
    unit: "%",
    series: [{ name: "SpO₂", color: C.accent }],
    has: (v) => !!v.spo2,
    pick: (v) => ({ "SpO₂": num(v.spo2 ?? "") }),
  },
  {
    key: "temperature",
    title: "Temperature",
    unit: "",
    series: [{ name: "Temperature", color: C.warning }],
    has: (v) => !!v.temperature,
    pick: (v) => ({ Temperature: num(v.temperature ?? "") }),
  },
];

export function VitalsTrendChart({ history }: { history: VitalsHistoryPoint[] }) {
  const charts = TREND_SPECS.map((spec) => ({
    spec,
    rows: toTrend(
      history.filter((p) => spec.has(p.vitals)),
      spec.pick,
    ),
  })).filter((c) => c.rows.length >= 2);

  return (
    <ChartCard
      title="Vitals trend across consultations"
      subtitle="Values stated in this patient's previous consultations, oldest to newest"
    >
      {charts.length === 0 ? (
        <EmptyChart>
          A trend appears once this patient has at least two consultations with recorded vitals.
        </EmptyChart>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {charts.map(({ spec, rows }) => (
            <div key={spec.key}>
              <p className="mb-2 text-body font-medium text-text-primary">
                {spec.title}
                {spec.unit && <span className="text-text-secondary"> ({spec.unit})</span>}
              </p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                    <CartesianGrid stroke={C.grid} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke={C.muted} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      stroke={C.muted}
                      domain={["auto", "auto"]}
                      allowDecimals={false}
                      tickCount={5}
                    />
                    <Tooltip />
                    {spec.series.length > 1 && <Legend iconType="circle" />}
                    {spec.series.map((s) => (
                      <Line
                        key={s.name}
                        type="monotone"
                        dataKey={s.name}
                        stroke={s.color}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        connectNulls
                        isAnimationActive
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------ AI insights bar chart */

export function InsightsBreakdownChart({
  recommendations,
}: {
  recommendations: AiRecommendation[];
}) {
  const rows = [
    {
      name: "Red flags",
      value: recommendations.filter((r) => r.is_red_flag).length,
      color: C.danger,
    },
    {
      name: "Possible considerations",
      value: recommendations.filter((r) => r.type === "possible_diagnosis" && !r.is_red_flag)
        .length,
      color: C.primary,
    },
    {
      name: "Suggested tests",
      value: recommendations.filter((r) => r.type === "recommended_test").length,
      color: C.secondary,
    },
    {
      name: "Follow-up",
      value: recommendations.filter((r) => r.type === "follow_up").length,
      color: C.accent,
    },
  ];
  const confidence = (["high", "medium", "low"] as ConfidenceLevel[]).map((level) => ({
    level,
    count: recommendations.filter((r) => r.confidence === level).length,
  }));

  return (
    <ChartCard
      title="AI suggestions breakdown"
      subtitle="Unverified suggestions that need doctor review"
    >
      {recommendations.length === 0 ? (
        <EmptyChart>No AI suggestions have been generated for this consultation.</EmptyChart>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
              >
                <CartesianGrid stroke={C.grid} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={132}
                  tick={{ fontSize: 12 }}
                  stroke={C.muted}
                />
                <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={16}>
                  {rows.map((r) => (
                    <Cell key={r.name} fill={r.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-caption text-text-secondary">
            Model-stated confidence: {confidence.map((c) => `${c.count} ${c.level}`).join(" · ")}
          </p>
        </div>
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------- pipeline progress */

const CONFIDENCE_STEPS: Record<ConfidenceLevel, number> = { low: 1, medium: 2, high: 3 };

export function AiPipelineCard({
  hasTranscript,
  entities,
  hasSoap,
  hasSummary,
  hasRecommendations,
  failedStage,
}: {
  hasTranscript: boolean;
  entities: AiEntities | null;
  hasSoap: boolean;
  hasSummary: boolean;
  hasRecommendations: boolean;
  failedStage: string | null | undefined;
}) {
  const stages = [
    { key: "transcribe", label: "Transcript", done: hasTranscript },
    { key: "entities", label: "Clinical entities", done: !!entities },
    { key: "soap", label: "SOAP note", done: hasSoap },
    { key: "summary", label: "Summary", done: hasSummary },
    { key: "recommendations", label: "Suggestions", done: hasRecommendations },
  ];
  const level = entities?.extraction_confidence ?? null;
  return (
    <ChartCard title="AI processing" subtitle="What the pipeline produced for this consultation">
      <ol className="flex flex-col gap-2.5">
        {stages.map((stage) => {
          const failed = failedStage === stage.key && !stage.done;
          return (
            <li key={stage.key} className="flex items-center gap-2.5 text-body">
              <span
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full text-white",
                  stage.done ? "bg-success" : failed ? "bg-danger" : "bg-border",
                )}
              >
                {stage.done ? (
                  <Check className="h-3 w-3" />
                ) : failed ? (
                  <X className="h-3 w-3" />
                ) : null}
              </span>
              <span className={stage.done ? "text-text-primary" : "text-text-secondary"}>
                {stage.label}
              </span>
              <span className="ml-auto text-caption text-text-secondary">
                {stage.done ? "Ready" : failed ? "Failed" : "Not generated"}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-5 border-t border-border pt-4">
        <div className="mb-1.5 flex items-center justify-between text-caption text-text-secondary">
          <span className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" /> Extraction confidence
          </span>
          <span className="capitalize text-text-primary">{level ?? "Not available"}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5" aria-hidden>
          {[1, 2, 3].map((step) => (
            <span
              key={step}
              className={cn(
                "h-2 rounded-full",
                level && step <= CONFIDENCE_STEPS[level]
                  ? level === "high"
                    ? "bg-success"
                    : level === "medium"
                      ? "bg-warning"
                      : "bg-danger"
                  : "bg-border",
              )}
            />
          ))}
        </div>
      </div>
    </ChartCard>
  );
}
