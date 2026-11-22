"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  FileImage,
  FileText,
  Loader2,
  ShieldAlert,
} from "lucide-react";

import { StatusBadge } from "@/components/badges/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { patientService } from "@/features/patients/services/patient.service";
import { reportService } from "@/features/reports/services/report.service";
import type { AiEntityItem } from "@/types/ai";

import {
  useConsultationActions,
  useConsultationWorkspace,
} from "../hooks/use-consultation-workspace";
import { useConsultationDocuments } from "../hooks/use-consultation-documents";
import {
  EmptyStageState,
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
  } = data;
  const approved = consultation.status === "approved";
  const canApprove = consultation.status === "pending_review";
  const locked = approved;
  const redFlags = recommendations.filter((r) => r.is_red_flag);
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
            <StatusBadge status={consultation.status} />
          </div>
          <p className="mt-1 text-body text-text-secondary">
            <Link
              href={`/patients/${patient.id}`}
              className="font-medium text-primary hover:underline"
            >
              {patient.full_name}
            </Link>{" "}
            · {patient.uhid} · {patient.age} yrs ·{" "}
            <span className="capitalize">{patient.gender}</span> · {when}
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

          <div className="grid gap-4 lg:grid-cols-3">
            <SymptomSeverityChart entities={entities} />
            <VitalsRangeChart entities={entities} />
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

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <VitalsTrendChart history={vitals_history} />
            </div>
            <div className="lg:col-span-2">
              <InsightsBreakdownChart recommendations={recommendations} />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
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
            <OverviewCard title="Risk assessment">
              <p className="text-caption text-text-secondary">
                Not assessed. CliniScribe does not compute a validated risk score, so none is shown.
              </p>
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
          {docs.length === 0 ? (
            <Card>
              <CardContent>
                <EmptyStageState
                  label="attached documents"
                  readOnly
                  onRetry={() => undefined}
                  retryPending={false}
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {docs.map((doc) => (
                <Card key={doc.id}>
                  <CardContent className="flex items-center gap-3 pt-6">
                    {doc.file_type === "pdf" ? (
                      <FileText className="h-8 w-8 shrink-0 text-danger" />
                    ) : (
                      <FileImage className="h-8 w-8 shrink-0 text-primary" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body font-medium text-text-primary">
                        {doc.file_name}
                      </p>
                      <p className="text-caption text-text-secondary">
                        {doc.file_type.toUpperCase()} ·{" "}
                        {new Date(doc.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <Button asChild variant="secondary" size="sm">
                      <a href={patientService.documentDownloadUrl(doc.patient_id, doc.id)}>
                        <Download className="h-3.5 w-3.5" /> Download
                      </a>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
