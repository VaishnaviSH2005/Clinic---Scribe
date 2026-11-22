"use client";

import { AlertTriangle, CalendarClock, Gauge, Stethoscope } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Consultation, ConsultationContext } from "@/types/consultation";
import type { ConsultationPatientContext } from "@/types/consultation";

import { SpecialtyArt, detectSpecialty } from "./results-imagery";

const SPECIALTY_LABEL = {
  cardiology: "Cardiology",
  hematology: "Hematology",
  general: "Consultation",
} as const;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function Highlight({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Stethoscope;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-white/10 p-3 backdrop-blur-sm">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
        <Icon className="h-4.5 w-4.5" />
      </span>
      <div className="min-w-0">
        <p className="text-caption text-white/70">{label}</p>
        <p className="truncate text-body font-semibold">{children}</p>
      </div>
    </div>
  );
}

interface ResultsHeroProps {
  patient: ConsultationPatientContext;
  consultation: Consultation;
  context: ConsultationContext;
  primaryConcern: string | null | undefined;
  highestSeverity: string | null;
  redFlagCount: number;
  followUpDate: string | null | undefined;
}

// Header banner: patient identity + the four highlights that matter at a glance. Every
// value is a stored fact; "—" is shown instead of guessing when something is not recorded.
export function ResultsHero({
  patient,
  consultation,
  context,
  primaryConcern,
  highestSeverity,
  redFlagCount,
  followUpDate,
}: ResultsHeroProps) {
  const specialty = detectSpecialty(context.department_name);
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-2xl p-6 text-white shadow-md",
        specialty === "hematology"
          ? "bg-gradient-to-br from-[#7F1D1D] via-[#9F1239] to-primary"
          : "bg-gradient-to-br from-sidebar via-primary to-secondary",
      )}
    >
      <SpecialtyArt
        specialty={specialty}
        className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 text-white opacity-30 sm:h-80 sm:w-80"
      />
      <div className="relative flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 text-h4 ring-2 ring-white/30">
            {initials(patient.full_name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-h3 text-white">{patient.full_name}</h2>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-caption font-semibold capitalize text-primary">
                {consultation.status.replace("_", " ")}
              </span>
            </div>
            <p className="mt-1 text-body text-white/80">
              {patient.uhid} · {patient.age} yrs ·{" "}
              <span className="capitalize">{patient.gender}</span>
              {patient.blood_group ? ` · Blood group ${patient.blood_group}` : ""}
            </p>
            <p className="text-caption text-white/70">
              {[
                SPECIALTY_LABEL[specialty] !== "Consultation"
                  ? SPECIALTY_LABEL[specialty]
                  : context.department_name,
                context.doctor_name ? `Dr. ${context.doctor_name.replace(/^Dr\.?\s*/i, "")}` : null,
                context.hospital_name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Highlight icon={Stethoscope} label="Primary concern">
            {primaryConcern || "—"}
          </Highlight>
          <Highlight icon={Gauge} label="Highest severity stated">
            <span className="capitalize">{highestSeverity ?? "Not stated"}</span>
          </Highlight>
          <Highlight icon={AlertTriangle} label="AI red flags">
            {redFlagCount === 0 ? "None raised" : redFlagCount}
          </Highlight>
          <Highlight icon={CalendarClock} label="Follow-up">
            {followUpDate ? new Date(followUpDate).toLocaleDateString() : "Not scheduled"}
          </Highlight>
        </div>
      </div>
    </section>
  );
}
