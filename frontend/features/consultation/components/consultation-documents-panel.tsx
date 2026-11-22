"use client";

import { useRef, useState } from "react";
import { Download, FileImage, FileText, UploadCloud } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { patientService } from "@/features/patients/services/patient.service";
import { cn } from "@/lib/utils";

import {
  useConsultationDocuments,
  useUploadConsultationDocument,
} from "../hooks/use-consultation-documents";

const ACCEPT = "application/pdf,image/jpeg,image/png";

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface Props {
  patientId: string;
  consultationId: string;
  /** Approved consultations are locked: documents can be viewed but not added. */
  readOnly: boolean;
}

// Additional Records (reference design, screen 1). Documents are stored against the
// patient + consultation + hospital and are shown to the doctor as-is. CliniScribe does
// not read or interpret their content, and the copy says so.
export function ConsultationDocumentsPanel({ patientId, consultationId, readOnly }: Props) {
  const { data: documents, isLoading } = useConsultationDocuments(patientId, consultationId);
  const upload = useUploadConsultationDocument(patientId, consultationId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const send = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => upload.mutate({ file }));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Additional records (optional)</CardTitle>
        <p className="text-caption text-text-secondary">
          Attach MRI, X-ray, ECG, CBC or other investigation documents (PDF, JPG, PNG). They are
          stored with this consultation for your review; CliniScribe does not interpret their
          contents.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!readOnly && (
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload supporting documents"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              send(e.dataTransfer.files);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-center transition-colors hover:border-primary",
              dragging && "border-primary bg-primary/5",
              upload.isPending && "opacity-60",
            )}
          >
            <UploadCloud className="h-6 w-6 text-primary" />
            <p className="text-body text-text-primary">
              Drag &amp; drop files here or <span className="font-medium">click to upload</span>
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                send(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        )}

        {isLoading ? (
          <Skeleton className="h-14 w-full" />
        ) : documents && documents.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {documents.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center gap-3 rounded-md border border-border p-3"
              >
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
                    {doc.file_type.toUpperCase()} · {formatSize(doc.file_size_bytes)}
                  </p>
                </div>
                <a
                  href={patientService.documentDownloadUrl(doc.patient_id, doc.id)}
                  aria-label={`Download ${doc.file_name}`}
                  className="text-primary hover:opacity-80"
                >
                  <Download className="h-4 w-4" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-caption text-text-secondary">No documents attached yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
