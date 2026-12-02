"use client";

import { useState } from "react";
import { CalendarClock, CalendarPlus, Check, RotateCw, UserX, X } from "lucide-react";

import { StatusBadge } from "@/components/badges/status-badge";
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
import { Textarea } from "@/components/ui/textarea";
import {
  APPOINTMENT_TYPE_LABEL,
  type Appointment,
  type AppointmentType,
} from "@/types/appointment";

import { useFollowUpActions, useFollowUps, useScheduleFollowUp } from "../hooks/use-follow-ups";

const TYPES = Object.keys(APPOINTMENT_TYPE_LABEL) as AppointmentType[];

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

interface FollowUpContext {
  patientName: string;
  doctorName: string | null;
  hospitalName: string | null;
}

/* ------------------------------------------------------------------ dialog */

export function ScheduleFollowUpDialog({
  open,
  onOpenChange,
  consultationId,
  context,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  consultationId: string;
  context: FollowUpContext;
}) {
  const schedule = useScheduleFollowUp(consultationId);
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [date, setDate] = useState(toDateInput(tomorrow));
  const [time, setTime] = useState("10:00");
  const [type, setType] = useState<AppointmentType>("follow_up_consultation");
  const [instructions, setInstructions] = useState("");
  const [notes, setNotes] = useState("");

  const scheduledAt = date && time ? new Date(`${date}T${time}`) : null;
  const valid = !!scheduledAt && !Number.isNaN(scheduledAt.getTime()) && scheduledAt > new Date();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!scheduledAt || !valid) return;
    schedule.mutate(
      {
        scheduled_at: scheduledAt.toISOString(),
        appointment_type: type,
        instructions: instructions.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Schedule follow-up</DialogTitle>
          <DialogDescription>
            Books the next visit for this patient with the treating doctor and links it to this
            consultation.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <dl className="grid grid-cols-1 gap-2 rounded-md border border-border bg-surface p-3 text-body sm:grid-cols-3">
            <div>
              <dt className="text-caption text-text-secondary">Patient</dt>
              <dd className="font-medium text-text-primary">{context.patientName}</dd>
            </div>
            <div>
              <dt className="text-caption text-text-secondary">Doctor</dt>
              <dd className="font-medium text-text-primary">{context.doctorName ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-caption text-text-secondary">Hospital</dt>
              <dd className="font-medium text-text-primary">{context.hospitalName ?? "—"}</dd>
            </div>
          </dl>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fu-date">Date</Label>
              <Input
                id="fu-date"
                type="date"
                min={toDateInput(new Date())}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fu-time">Time</Label>
              <Input
                id="fu-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
              />
            </div>
          </div>
          {!valid && (
            <p className="-mt-2 text-caption text-danger">Choose a date and time in the future.</p>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fu-type">Appointment type</Label>
            <Select
              id="fu-type"
              value={type}
              onChange={(e) => setType(e.target.value as AppointmentType)}
            >
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {APPOINTMENT_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fu-instructions">Instructions for the patient</Label>
            <Textarea
              id="fu-instructions"
              rows={2}
              maxLength={2000}
              placeholder="e.g. Bring the latest ECG report"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fu-notes">Internal notes</Label>
            <Textarea
              id="fu-notes"
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={schedule.isPending} disabled={!valid}>
              <CalendarPlus className="h-4 w-4" /> Schedule follow-up
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------- list */

function RescheduleInline({
  appointment,
  onSubmit,
  onCancel,
  pending,
}: {
  appointment: Appointment;
  onSubmit: (iso: string) => void;
  onCancel: () => void;
  pending: boolean;
}) {
  const current = new Date(appointment.scheduled_at);
  const [value, setValue] = useState(
    `${toDateInput(current)}T${pad(current.getHours())}:${pad(current.getMinutes())}`,
  );
  const when = new Date(value);
  const valid = !Number.isNaN(when.getTime()) && when > new Date();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        type="datetime-local"
        aria-label="New date and time"
        className="h-9 w-auto"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button
        size="sm"
        disabled={!valid}
        loading={pending}
        onClick={() => onSubmit(when.toISOString())}
      >
        Save
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

export function FollowUpPanel({
  consultationId,
  canSchedule,
  onSchedule,
}: {
  consultationId: string;
  /** Follow-ups need the consultation's results to be ready (pending review or approved). */
  canSchedule: boolean;
  onSchedule: () => void;
}) {
  const { data: followUps, isLoading } = useFollowUps(consultationId);
  const actions = useFollowUpActions(consultationId);
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-body-lg">
            <CalendarClock className="h-5 w-5 text-primary" /> Follow-up appointments
          </CardTitle>
          <p className="mt-1 text-caption text-text-secondary">
            Linked to this consultation and shown in Appointments and the patient&apos;s profile.
          </p>
        </div>
        {canSchedule && (
          <Button onClick={onSchedule}>
            <CalendarPlus className="h-4 w-4" /> Schedule follow-up
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-caption text-text-secondary">Loading…</p>
        ) : !followUps || followUps.length === 0 ? (
          <p className="text-caption text-text-secondary">
            No follow-up has been scheduled for this consultation.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {followUps.map((a) => {
              const open = a.status === "upcoming" || a.status === "checked_in";
              const past = new Date(a.scheduled_at).getTime() <= Date.now();
              return (
                <li key={a.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-body font-medium text-text-primary">
                      {formatWhen(a.scheduled_at)}
                    </span>
                    {a.appointment_type && (
                      <Badge variant="outline">{APPOINTMENT_TYPE_LABEL[a.appointment_type]}</Badge>
                    )}
                    <StatusBadge status={a.status} />
                  </div>
                  {a.instructions && (
                    <p className="text-body text-text-secondary">Instructions: {a.instructions}</p>
                  )}
                  {a.notes && <p className="text-caption text-text-secondary">Notes: {a.notes}</p>}
                  {open &&
                    (reschedulingId === a.id ? (
                      <RescheduleInline
                        appointment={a}
                        pending={actions.reschedule.isPending}
                        onCancel={() => setReschedulingId(null)}
                        onSubmit={(iso) =>
                          actions.reschedule.mutate(
                            { id: a.id, scheduledAt: iso },
                            { onSuccess: () => setReschedulingId(null) },
                          )
                        }
                      />
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setReschedulingId(a.id)}
                        >
                          <RotateCw className="h-3.5 w-3.5" /> Reschedule
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={actions.complete.isPending}
                          onClick={() => actions.complete.mutate(a.id)}
                        >
                          <Check className="h-3.5 w-3.5" /> Mark completed
                        </Button>
                        {past && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={actions.noShow.isPending}
                            onClick={() => actions.noShow.mutate(a.id)}
                          >
                            <UserX className="h-3.5 w-3.5" /> No-show
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={actions.cancel.isPending}
                          onClick={() => actions.cancel.mutate(a.id)}
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      </div>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
