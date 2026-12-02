"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  Check,
  Download,
  Loader2,
  ShieldAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { reportService } from "@/features/reports/services/report.service";
import type { AiEntityItem } from "@/types/ai";

import {
  useConsultationActions,
  useConsultationWorkspace,
} from "../hooks/use-consultation-workspace";
import { useConsultationDocuments } from "../hooks/use-consultation-documents";
import {
  FindingsTab,
  InsightsTab,
  ProcessingNotice,
  SoapTab,
  SummaryTab,
} from "./ai-assistant-panel";
import {
  AiPipelineCard,
  InsightsBreakdownChart,
  ResultsStatTiles,
  SymptomSeverityChart,
  VitalsRangeChart,
  VitalsTrendChart,
} from "./results-visuals";
import { AttachedDocumentsGallery, BodyMapCard } from "./results-imagery";
import { FollowUpPanel, ScheduleFollowUpDialog } from "./follow-up-panel";
import { HeartRiskCard } from "./heart-risk-card";
import { useFollowUps } from "../hooks/use-follow-ups";
import { ResultsHero } from "./results-hero";

function EntityList({ items, emptyLabel }: { items: AiEntityItem[]; emptyLabel: string }) {
  const present = items.filter((i) => !i.negated);
  const denied = items.filter((i) => i.negated);
  if (items.length === 0) return <p className="text-caption text-text-secondary">{emptyLabel}</p>;
  return (
    <div className="flex flex-col gap-2">
      {present.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {present.map((item, i) => (
            <Badge key={i} variant="default" className="capitalize">
              {item.text}
              {item.severity ? ` (${item.severity})` : ""}
            </Badge>
          ))}
        </div>
      )}
      {denied.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-caption text-text-secondary">Denied / not present:</span>
          {denied.map((item, i) => (
            <Badge key={i} variant="outline" className="capitalize">
              {item.text}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function OverviewCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function ConsultationResultsView({ consultationId }: { consultationId: string }) {
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const followUps = useFollowUps(consultationId);
  const router = useRouter();
  const { data, isLoading, isError } = useConsultationWorkspace(consultationId);
  const actions = useConsultationActions(consultationId);
  const patientId = data?.patient.id;
  const documents = useConsultationDocuments(patientId, consultationId);
  const report = useQuery({
    queryKey: ["consultations", consultationId, "report"],
    queryFn: async () => {
      const result = await reportService.list({ page: 1, pageSize: 50, patientId });
      return result.data.find((r) => r.consultation_id === consultationId) ?? null;
    },
    enabled: !!patientId && data?.consultation.status === "approved",
  });

  const backToTranscription = () => router.push(`/consultations/${consultationId}`);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <AlertTriangle className="h-6 w-6 text-danger" />
          <p className="text-body-lg font-medium text-text-primary">Consultation not found</p>
          <p className="text-body text-text-secondary">
            This consultation could not be located, or you do not have access to it.
          </p>
          <Button variant="secondary" onClick={() => router.push("/consultations")}>
            Back to consultations
          </Button>
        </CardContent>
      </Card>
    );
  }

  const {
    consultation,
    patient,
    ai_status,
    soap,
    summary,
    entities,
    recommendations,
    vitals_history,
    transcript,
    context,
  } = data;
  const approved = consultation.status === "approved";
  const canApprove = consultation.status === "pending_review";
  const locked = approved;
  const canFollowUp = consultation.status === "pending_review" || approved;
  const nextFollowUp = (followUps.data ?? [])
    .filter((a) => a.status === "upcoming" || a.status === "checked_in")
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0];
  const redFlags = recommendations.filter((r) => r.is_red_flag);
  const severityOrder = ["severe", "moderate", "mild"] as const;
  const highestSeverity =
    severityOrder.find((level) =>
      (entities?.symptoms ?? []).some((symptom) => !symptom.negated && symptom.severity === level),
    ) ?? null;
  const docs = documents.data ?? [];
  const shortId = `CS-${consultation.id.slice(0, 8).toUpperCase()}`;
  const when = new Date(consultation.started_at ?? consultation.created_at).toLocaleString();
  const reasonForVisit = summary?.chief_complaint || consultation.chief_complaint;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-h3 text-text-primary">Consultation Result</h1>
            <Badge variant="outline">#{shortId}</Badge>
          </div>
          <p className="mt-1 text-body text-text-secondary">
            <Link
              href={`/patients/${patient.id}`}
              className="font-medium text-primary hover:underline"
            >
              View patient profile
            </Link>{" "}
            · {when}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={backToTranscription}>
            <ArrowLeft className="h-4 w-4" /> Back to Transcription
          </Button>
          {approved && report.data?.pdf_url && (
            <Button asChild>
              <a href={reportService.downloadUrl(report.data.id)}>
                <Download className="h-4 w-4" /> Download Report
              </a>
            </Button>
          )}
          {canFollowUp && (
            <Button variant="secondary" onClick={() => setFollowUpOpen(true)}>
              <CalendarPlus className="h-4 w-4" /> Schedule Follow-up
            </Button>
          )}
          {canApprove && (
            <Button onClick={() => actions.approve.mutate()} loading={actions.approve.isPending}>
              <Check className="h-4 w-4" /> Approve Consultation
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-md border border-border bg-surface px-4 py-3 text-caption text-text-secondary">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>
          AI-generated content below is a documentation aid, not a diagnosis. It must be reviewed
          and approved by the treating doctor before it becomes part of the clinical record.
        </span>
      </div>

      <ProcessingNotice aiStatus={ai_status} />
      {consultation.status === "ai_processing" && (
        <div className="flex items-center gap-2 text-body text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-primary" /> Results are being generated…
        </div>
      )}

      <ResultsHero
        patient={patient}
        consultation={consultation}
        context={context}
        primaryConcern={reasonForVisit}
        highestSeverity={highestSeverity}
        redFlagCount={redFlags.length}
        followUpDate={nextFollowUp?.scheduled_at ?? report.data?.follow_up_date}
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="soap">SOAP</TabsTrigger>
          <TabsTrigger value="findings">Findings</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="documents">Attached Reports ({docs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-4 pt-4">
          <ResultsStatTiles
            entities={entities}
            recommendations={recommendations}
            documentCount={docs.length}
            audioSeconds={transcript.audio_duration_seconds}
          />

          <HeartRiskCard consultationId={consultationId} />

          <div className="grid gap-4 lg:grid-cols-3">
            <BodyMapCard entities={entities} />
            <SymptomSeverityChart entities={entities} />
            <AiPipelineCard
              hasTranscript={
                (transcript.cleaned_transcript ?? transcript.raw_transcript).length > 0
              }
              entities={entities}
              hasSoap={!!soap}
              hasSummary={!!summary}
              hasRecommendations={recommendations.length > 0}
              failedStage={ai_status.failed_stage}
            />
          </div>

          <VitalsRangeChart entities={entities} />

          <VitalsTrendChart history={vitals_history} />

          {docs.length > 0 && <AttachedDocumentsGallery docs={docs} />}

          <FollowUpPanel
            consultationId={consultationId}
            canSchedule={canFollowUp}
            onSchedule={() => setFollowUpOpen(true)}
          />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <InsightsBreakdownChart recommendations={recommendations} />
            <OverviewCard title="Reason for consultation">
              <p className="text-body text-text-primary">{reasonForVisit || "Not recorded."}</p>
            </OverviewCard>
            <OverviewCard title="Red flags raised by AI">
              {redFlags.length === 0 ? (
                <p className="text-caption text-text-secondary">
                  None flagged. This is not a clinical clearance.
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {redFlags.map((r) => (
                    <li key={r.id} className="flex gap-2 text-body text-text-primary">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                      {r.content}
                    </li>
                  ))}
                </ul>
              )}
            </OverviewCard>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <OverviewCard title="Presenting symptoms (stated in conversation)">
              <EntityList
                items={entities?.symptoms ?? []}
                emptyLabel="No symptoms were extracted."
              />
            </OverviewCard>
            <OverviewCard title="Relevant medical history">
              <EntityList
                items={entities?.medical_history ?? []}
                emptyLabel="No history was extracted."
              />
            </OverviewCard>
            <OverviewCard title="Current medications">
              <EntityList
                items={entities?.medications ?? []}
                emptyLabel="No medications were mentioned."
              />
            </OverviewCard>
            <OverviewCard title="Allergies">
              <EntityList
                items={entities?.allergies ?? []}
                emptyLabel="No allergies were mentioned."
              />
            </OverviewCard>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-body-lg">Clinical summary</CardTitle>
            </CardHeader>
            <CardContent>
              <SummaryTab
                summary={summary}
                readOnly={locked}
                onSave={(payload) => actions.updateSummary.mutate(payload)}
                saving={actions.updateSummary.isPending}
                onRetry={() => actions.retryStage.mutate("summary")}
                retryPending={actions.retryStage.isPending}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="soap">
          <Card>
            <CardContent>
              <SoapTab
                soap={soap}
                readOnly={locked}
                onSave={(payload) => actions.updateSoap.mutate(payload)}
                saving={actions.updateSoap.isPending}
                onRetry={() => actions.retryStage.mutate("soap")}
                retryPending={actions.retryStage.isPending}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="findings">
          <Card>
            <CardContent>
              <FindingsTab
                entities={entities}
                readOnly={locked}
                onRetry={() => actions.retryStage.mutate("entities")}
                retryPending={actions.retryStage.isPending}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="insights">
          <Card>
            <CardContent>
              <InsightsTab
                recommendations={recommendations}
                readOnly={locked}
                onRetry={() => actions.retryStage.mutate("recommendations")}
                retryPending={actions.retryStage.isPending}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents">
          <AttachedDocumentsGallery docs={docs} />
        </TabsContent>
      </Tabs>
      {followUpOpen && (
        <ScheduleFollowUpDialog
          open={followUpOpen}
          onOpenChange={setFollowUpOpen}
          consultationId={consultationId}
          context={{
            patientName: patient.full_name,
            doctorName: context.doctor_name,
            hospitalName: context.hospital_name,
          }}
        />
      )}
    </div>
  );
}
