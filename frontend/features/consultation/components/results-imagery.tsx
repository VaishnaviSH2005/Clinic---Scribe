"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Download, FileImage, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { patientService } from "@/features/patients/services/patient.service";
import { cn } from "@/lib/utils";
import type { AiEntities } from "@/types/ai";
import type { PatientDocument } from "@/types/document";

/* ----------------------------------------------------------------- specialty art */

export type Specialty = "cardiology" | "hematology" | "general";

export function detectSpecialty(departmentName: string | null | undefined): Specialty {
  const name = (departmentName ?? "").toLowerCase();
  if (name.includes("cardio")) return "cardiology";
  if (name.includes("hemat")) return "hematology";
  return "general";
}

/** Decorative illustration for the hero banner. Carries no clinical data. */
export function SpecialtyArt({
  specialty,
  className,
}: {
  specialty: Specialty;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <svg
      viewBox="0 0 220 220"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {[100, 76, 52].map((r, i) => (
        <circle key={r} cx="110" cy="110" r={r} strokeOpacity={0.18 + i * 0.08} />
      ))}
      {specialty === "cardiology" && (
        <motion.path
          d="M110 160s-44-27-58-56a34 34 0 0 1 58-33 34 34 0 0 1 58 33c-14 29-58 56-58 56z"
          fill="currentColor"
          fillOpacity={0.22}
          strokeWidth="2.5"
          animate={reduce ? undefined : { scale: [1, 1.05, 1] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformOrigin: "110px 110px" }}
        />
      )}
      {specialty === "hematology" && (
        <g>
          <path
            d="M110 52s-42 50-42 82a42 42 0 0 0 84 0c0-32-42-82-42-82z"
            fill="currentColor"
            fillOpacity={0.22}
            strokeWidth="2.5"
          />
          <circle cx="170" cy="70" r="12" fill="currentColor" fillOpacity={0.2} />
          <circle cx="52" cy="150" r="9" fill="currentColor" fillOpacity={0.2} />
          <circle cx="176" cy="150" r="7" fill="currentColor" fillOpacity={0.2} />
        </g>
      )}
      {specialty === "general" && (
        <path
          d="M96 66h28v30h30v28h-30v30H96v-30H66V96h30z"
          fill="currentColor"
          fillOpacity={0.22}
          strokeWidth="2.5"
        />
      )}
    </svg>
  );
}

/* --------------------------------------------------------------------- body map */

type Region = "head" | "throat" | "chest" | "abdomen";

// Rule-based mapping from the extractor's fixed symptom vocabulary to a body region.
// Symptoms with no single region (fever, fatigue, joint pain …) are listed separately.
const SYMPTOM_REGION: Record<string, Region> = {
  headache: "head",
  dizziness: "head",
  "blurred vision": "head",
  "ear pain": "head",
  "runny nose": "head",
  "nasal congestion": "head",
  "loss of consciousness": "head",
  "sore throat": "throat",
  "chest pain": "chest",
  "shortness of breath": "chest",
  "difficulty breathing": "chest",
  breathlessness: "chest",
  cough: "chest",
  wheezing: "chest",
  palpitations: "chest",
  "low oxygen saturation": "chest",
  "abdominal pain": "abdomen",
  "stomach pain": "abdomen",
  nausea: "abdomen",
  vomiting: "abdomen",
  diarrhea: "abdomen",
  constipation: "abdomen",
  bloating: "abdomen",
  cramps: "abdomen",
  "loss of appetite": "abdomen",
};

const REGION_LABEL: Record<Region, string> = {
  head: "Head",
  throat: "Throat",
  chest: "Chest",
  abdomen: "Abdomen",
};

const REGION_SHAPE: Record<Region, { cx: number; cy: number; rx: number; ry: number }> = {
  head: { cx: 100, cy: 44, rx: 24, ry: 26 },
  throat: { cx: 100, cy: 80, rx: 13, ry: 11 },
  chest: { cx: 100, cy: 128, rx: 36, ry: 30 },
  abdomen: { cx: 100, cy: 196, rx: 30, ry: 28 },
};

export function BodyMapCard({ entities }: { entities: AiEntities | null }) {
  const reduce = useReducedMotion();
  const reported = (entities?.symptoms ?? []).filter((s) => !s.negated);
  const byRegion = new Map<Region, string[]>();
  const other: string[] = [];
  for (const symptom of reported) {
    const region = SYMPTOM_REGION[symptom.text.toLowerCase()];
    if (region) byRegion.set(region, [...(byRegion.get(region) ?? []), symptom.text]);
    else other.push(symptom.text);
  }

  return (
    <Card className="h-full overflow-hidden border-0 bg-gradient-to-br from-sidebar to-primary text-white">
      <CardHeader>
        <CardTitle className="text-body-lg text-white">Body regions mentioned</CardTitle>
        <p className="text-caption text-white/70">
          Mapped from symptoms stated in the conversation. Not a diagnosis or a scan.
        </p>
      </CardHeader>
      <CardContent className="flex items-center gap-4">
        <svg viewBox="0 0 200 430" className="h-64 w-28 shrink-0" aria-label="Body map">
          <defs>
            <linearGradient id="body-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.15" />
            </linearGradient>
            <filter id="region-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>
          <g fill="url(#body-fill)" stroke="#BFDBFE" strokeOpacity="0.55" strokeWidth="1.5">
            <circle cx="100" cy="44" r="24" />
            <rect x="91" y="66" width="18" height="16" rx="5" />
            <path d="M60 88Q100 74 140 88L148 214Q100 232 52 214Z" />
            <path d="M60 90L38 108L24 214L42 220L58 132Z" />
            <path d="M140 90L162 108L176 214L158 220L142 132Z" />
            <path d="M68 222L62 418L90 418L100 262L110 418L138 418L132 222Z" />
          </g>
          {(Object.keys(REGION_SHAPE) as Region[]).map((region) => {
            const shape = REGION_SHAPE[region];
            const active = byRegion.has(region);
            return (
              <g key={region}>
                {active && (
                  <motion.ellipse
                    {...shape}
                    fill="#F87171"
                    filter="url(#region-glow)"
                    animate={reduce ? undefined : { opacity: [0.55, 1, 0.55] }}
                    transition={{ duration: 2.2, repeat: Infinity }}
                  />
                )}
                <ellipse
                  {...shape}
                  fill={active ? "#EF4444" : "transparent"}
                  fillOpacity={active ? 0.45 : 0}
                  stroke={active ? "#FCA5A5" : "#BFDBFE"}
                  strokeOpacity={active ? 1 : 0.25}
                  strokeDasharray={active ? undefined : "3 4"}
                />
              </g>
            );
          })}
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {(Object.keys(REGION_SHAPE) as Region[]).map((region) => {
            const items = byRegion.get(region);
            return (
              <div
                key={region}
                className={cn(
                  "flex items-center gap-2 rounded-full px-3 py-1.5 text-body",
                  items ? "bg-danger/25 text-white" : "bg-white/5 text-white/50",
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    items ? "bg-red-300" : "bg-white/30",
                  )}
                />
                <span className="font-medium">{REGION_LABEL[region]}</span>
                {items && (
                  <span className="min-w-0 truncate text-caption capitalize text-white/80">
                    {items.join(", ")}
                  </span>
                )}
              </div>
            );
          })}
          {other.length > 0 && (
            <p className="mt-1 text-caption text-white/70">
              <span className="font-medium text-white">General / other:</span>{" "}
              <span className="capitalize">{other.join(", ")}</span>
            </p>
          )}
          {reported.length === 0 && (
            <p className="text-caption text-white/70">No symptoms were extracted.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------- document thumbnail */

export function DocumentThumb({ doc, className }: { doc: PatientDocument; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = patientService.documentDownloadUrl(doc.patient_id, doc.id);
  const isImage = doc.file_type !== "pdf";
  return (
    <div
      className={cn(
        "relative flex h-36 w-full items-center justify-center overflow-hidden rounded-lg bg-sidebar",
        className,
      )}
    >
      {isImage && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- authenticated API download, not a static asset
        <img
          src={url}
          alt={doc.file_name}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
          loading="lazy"
        />
      ) : (
        <div className="flex flex-col items-center gap-1 text-white/80">
          {isImage ? <FileImage className="h-9 w-9" /> : <FileText className="h-9 w-9" />}
          <span className="text-caption">{doc.file_type.toUpperCase()}</span>
        </div>
      )}
      {doc.document_category && (
        <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-caption text-white">
          {doc.document_category}
        </span>
      )}
    </div>
  );
}

export function AttachedDocumentsGallery({ docs }: { docs: PatientDocument[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body-lg">Attached reports ({docs.length})</CardTitle>
        <p className="text-caption text-text-secondary">
          Stored with this consultation. CliniScribe does not read or interpret their contents.
        </p>
      </CardHeader>
      <CardContent>
        {docs.length === 0 ? (
          <p className="text-caption text-text-secondary">No documents attached.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {docs.map((doc) => (
              <div key={doc.id} className="flex flex-col gap-2">
                <DocumentThumb doc={doc} />
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-medium text-text-primary">
                      {doc.file_name}
                    </p>
                    <p className="text-caption text-text-secondary">
                      {new Date(doc.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Button asChild variant="secondary" size="sm">
                    <a
                      href={patientService.documentDownloadUrl(doc.patient_id, doc.id)}
                      aria-label={`Download ${doc.file_name}`}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
