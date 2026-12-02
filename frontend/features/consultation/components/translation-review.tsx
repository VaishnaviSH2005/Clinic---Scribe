"use client";

import { useState } from "react";
import { AlertTriangle, Check, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { TranscriptSegment } from "@/types/ai";

// Recognition confidence below this is shown as "low" (exp of the recogniser's average token log-prob).
const LOW_CONFIDENCE = 0.6;

interface TranslationReviewProps {
  original: TranscriptSegment[];
  translated: TranscriptSegment[];
  edited: boolean;
  saving: boolean;
  confirming: boolean;
  onSave: (segments: { i: number; text: string }[]) => void;
  onConfirm: () => void;
}

// Kannada consultations: the English text is machine-translated from machine-recognised speech, and
// both steps can be wrong (missed sentences, invented words, inverted negation). Nothing clinical is
// generated until the treating doctor has compared the two and confirmed (or corrected) the English.
export function TranslationReview({
  original,
  translated,
  edited,
  saving,
  confirming,
  onSave,
  onConfirm,
}: TranslationReviewProps) {
  const [draft, setDraft] = useState<string[]>(() => translated.map((s) => s.text));
  const changed = draft.some((text, i) => text !== translated[i]?.text);
  const lowCount = original.filter((s) => s.confidence < LOW_CONFIDENCE).length;

  const save = () =>
    onSave(
      draft.map((text, i) => ({ i, text })).filter(({ i, text }) => text !== translated[i]?.text),
    );

  return (
    <Card className="border-warning/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-warning" /> Verify the English translation
        </CardTitle>
        <p className="text-body text-text-secondary">
          Kannada recordings are recognised and translated by AI, and both steps can make mistakes
          (missed sentences, wrong words, reversed &ldquo;no&rdquo;). Check each line against the
          Kannada, correct the English, then confirm. Clinical notes are generated only from the
          English you confirm.
        </p>
        {lowCount > 0 && (
          <p className="text-body font-medium text-danger">
            {lowCount} of {original.length} lines have low recognition confidence. Listen to the
            recording and check them carefully.
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="hidden grid-cols-2 gap-4 text-caption font-medium text-text-secondary md:grid">
          <span>ಕನ್ನಡ (recognised, read-only)</span>
          <span>English (editable)</span>
        </div>
        {original.map((segment, i) => {
          const low = segment.confidence < LOW_CONFIDENCE;
          return (
            <div
              key={i}
              className={cn(
                "grid gap-3 rounded-md border p-3 md:grid-cols-2",
                low ? "border-danger/40 bg-danger/5" : "border-border",
              )}
            >
              <div>
                <p className="text-body text-text-primary" lang="kn">
                  {segment.text}
                </p>
                <p className={cn("mt-1 text-caption", low ? "text-danger" : "text-text-secondary")}>
                  {Math.floor(segment.timestamp_start / 60)}:
                  {String(Math.floor(segment.timestamp_start % 60)).padStart(2, "0")} · recognition
                  confidence {Math.round(segment.confidence * 100)}%{low ? " (low)" : ""}
                </p>
              </div>
              <Textarea
                aria-label={`English translation of line ${i + 1}`}
                rows={2}
                maxLength={2000}
                value={draft[i] ?? ""}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev.map((text, index) => (index === i ? e.target.value : text)),
                  )
                }
              />
            </div>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <span className="text-caption text-text-secondary">
            {edited || changed ? "You have corrected the translation." : "No corrections made."}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={save} disabled={!changed} loading={saving}>
              <Save className="h-4 w-4" /> Save corrections
            </Button>
            <Button onClick={onConfirm} disabled={changed} loading={confirming}>
              <Check className="h-4 w-4" /> Confirm &amp; generate notes
            </Button>
          </div>
        </div>
        {changed && (
          <p className="text-caption text-text-secondary">
            Save your corrections before confirming.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
