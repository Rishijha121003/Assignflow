import { Download, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Badge, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  SubmissionGradeRow,
  SubmissionVersionList,
} from "@/features/assignments/components/AssignmentSubmissionsDialog";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import { useSubmissionDetail } from "../hooks/useSubmissions";
import type { GlobalSubmissionItem } from "../types/submission";

interface SubmissionInspectDialogProps {
  item: GlobalSubmissionItem | null;
  isTeacher: boolean;
  onClose: () => void;
}

export function SubmissionInspectDialog({
  item,
  isTeacher,
  onClose,
}: SubmissionInspectDialogProps) {
  const detailQuery = useSubmissionDetail(item?.id ?? null, Boolean(item));
  const [previewOpen, setPreviewOpen] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    setPreviewOpen(false);
    setDownloadError(null);
  }, [item?.id]);

  if (!item) return null;

  const sub = detailQuery.data;
  const isPreviewable = (name: string) => {
    const lower = name.toLowerCase();
    return lower.endsWith(".pdf") || lower.endsWith(".docx");
  };

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title={item.assignment_title}
      description={
        isTeacher
          ? `${item.student_name} (${item.student_email}) · ${item.class_name}`
          : `${item.class_name} · Submitted ${new Date(item.submitted_at).toLocaleString()}`
      }
      className="max-w-3xl"
    >
      {detailQuery.isLoading ? (
        <LoadingState message="Loading submission details..." />
      ) : detailQuery.isError ? (
        <ErrorState
          message={detailQuery.error.message}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : !sub ? null : isTeacher ? (
        <div className="space-y-3">
          {item.reevaluation_reason ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-blue-900">
              <strong>Re-evaluation Requested:</strong> {item.reevaluation_reason}
            </div>
          ) : null}
          <SubmissionGradeRow
            key={sub.id}
            assignmentId={item.assignment_id}
            maxMarks={item.max_marks}
            submission={sub}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 bg-white/85 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone={sub.status === "released" ? "emerald" : "amber"}>
                    {sub.status === "released" ? "Released" : "Pending Review"}
                  </Badge>
                  {sub.is_late ? <Badge tone="red">Late</Badge> : null}
                  {sub.verification_status === "VERIFIED" ? (
                    <Badge tone="emerald">Verified</Badge>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500 mt-1.5 break-all">
                  {sub.file_name} ({Math.max(1, Math.round(sub.file_size / 1024))} KB) &middot;
                  Attempt #{sub.attempt_number}
                </p>
                {sub.notes ? (
                  <p className="text-xs text-slate-600 mt-1 italic break-words [overflow-wrap:anywhere]">&ldquo;{sub.notes}&rdquo;</p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sub.preview_url && isPreviewable(sub.file_name) ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                ) : null}
                {sub.download_url ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDownloadError(null);
                      void downloadAuthenticatedFile(sub.download_url!, sub.file_name).catch(
                        (err) =>
                          setDownloadError(
                            err instanceof Error ? err.message : "Failed to download submission."
                          )
                      );
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                ) : null}
              </div>
            </div>
            {downloadError ? (
              <p className="text-xs font-medium text-red-600">{downloadError}</p>
            ) : null}

            {sub.status === "released" ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-900">Released Grade</span>
                  <span className="font-extrabold text-emerald-800">
                    {sub.grade !== null ? `${sub.grade} / ${sub.max_marks ?? item.max_marks}` : "Released"}
                  </span>
                </div>
                {sub.feedback ? <p className="text-xs text-slate-700">{sub.feedback}</p> : null}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Grade and feedback remain hidden until released by your teacher.
              </p>
            )}

            <div>
              <p className="text-xs font-semibold text-slate-700">Version History</p>
              <SubmissionVersionList submissionId={sub.id} />
            </div>
          </div>
          <FilePreviewDialog
            open={previewOpen}
            title={sub.file_name}
            previewUrl={sub.preview_url}
            downloadUrl={sub.download_url}
            fileName={sub.file_name}
            onClose={() => setPreviewOpen(false)}
          />
        </div>
      )}
    </Dialog>
  );
}

