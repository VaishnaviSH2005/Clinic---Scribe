import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

interface ConsultationStepperProps {
  hasAudio: boolean;
  hasTranscript: boolean;
  processing: boolean;
}

// Upload → Transcribe → View Results (reference design). Purely derived from the
// consultation's real state; it never advances on its own.
export function ConsultationStepper({
  hasAudio,
  hasTranscript,
  processing,
}: ConsultationStepperProps) {
  const current = hasTranscript ? 3 : hasAudio || processing ? 2 : 1;
  const steps = ["Upload", "Transcribe", "View Results"];
  return (
    <ol className="flex items-center gap-3" aria-label="Consultation progress">
      {steps.map((label, index) => {
        const step = index + 1;
        const done = step < current;
        const active = step === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-3 last:flex-none">
            <span
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border text-caption font-medium",
                done && "border-primary bg-primary text-white",
                active && "border-primary text-primary",
                !done && !active && "border-border text-text-secondary",
              )}
            >
              {done ? <Check className="h-4 w-4" /> : step}
            </span>
            <span
              className={cn(
                "text-body",
                active ? "font-medium text-text-primary" : "text-text-secondary",
              )}
            >
              {label}
            </span>
            {step < steps.length && <span className="h-px flex-1 bg-border" />}
          </li>
        );
      })}
    </ol>
  );
}
