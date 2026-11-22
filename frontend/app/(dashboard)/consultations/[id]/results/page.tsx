import { ConsultationResultsView } from "@/features/consultation/components/consultation-results-view";

interface ConsultationResultsPageProps {
  params: Promise<{ id: string }>;
}

// Separate Results screen for a consultation. Lives inside the dashboard shell, so the
// permanent sidebar stays visible; the transcript is intentionally NOT rendered here.
export default async function ConsultationResultsPage({ params }: ConsultationResultsPageProps) {
  const { id } = await params;
  return <ConsultationResultsView consultationId={id} />;
}
