import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  History,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Input } from "@/components/ui/Input";
import { Badge, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import type { SubmissionResponse } from "@/features/assignments/types/assignment";
import { useAuth } from "@/features/auth/useAuth";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  invalidateSubmissionsRevocationCaches,
  isRevocationApiError,
  useGradeSubmission,
  useReleaseSingleSubmission,
  useSubmissionDetail,
} from "../hooks/useSubmissions";
import { formatSubmissionApiError } from "../services/submissionsApi";
import type { GlobalSubmissionItem } from "../types/submission";
import { SubmissionVersionHistory } from "./SubmissionVersionHistory";

interface SubmissionInspectDialogProps {
  item: GlobalSubmissionItem | null;
  isTeacher: boolean;
  onClose: () => void;
  canPrevious?: boolean;
  canNext?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  positionLabel?: string | null;
}

function isPreviewable(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".docx");
}

function isReleasedSubmission(sub: SubmissionResponse): boolean {
  return sub.status === "released" || sub.grading_status === "RELEASED";
}

function getTeacherBadge(sub: SubmissionResponse): {
  label: string;
  tone: "emerald" | "blue" | "amber";
} {
  if (isReleasedSubmission(sub)) return { label: "RELEASED", tone: "emerald" };
  if (sub.grading_status === "DRAFT" || sub.status === "graded") {
    return { label: "DRAFT", tone: "blue" };
  }
  return { label: "UNGRADED", tone: "amber" };
}

function TeacherInspectPanel({
  item,
  sub,
}: {
  item: GlobalSubmissionItem;
  sub: SubmissionResponse;
}) {
  const qc = useQueryClient();
  const gradeMutation = useGradeSubmission();
  const releaseMutation = useReleaseSingleSubmission();

  const maxMarks = sub.max_marks ?? item.max_marks ?? 100;
  const released = isReleasedSubmission(sub);
  const badge = getTeacherBadge(sub);

  const [gradeVal, setGradeVal] = useState<string>(
    sub.grade !== null && sub.grade !== undefined ? String(sub.grade) : ""
  );
  const [feedbackVal, setFeedbackVal] = useState<string>(sub.feedback ?? "");
  const [showVersions, setShowVersions] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowNotice, setRowNotice] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    setGradeVal(sub.grade !== null && sub.grade !== undefined ? String(sub.grade) : "");
    setFeedbackVal(sub.feedback ?? "");
  }, [sub.id, sub.grade, sub.feedback]);

  const handleSaveDraftGrade = async () => {
    setRowError(null);
    setRowNotice(null);
    const trimmed = gradeVal.trim();
    const parsed = Number(trimmed);
    if (trimmed === "" || Number.isNaN(parsed) || !Number.isFinite(parsed) || parsed < 0 || parsed > maxMarks) {
      setRowError(`Enter a numeric grade between 0 and ${maxMarks}.`);
      return;
    }
    try {
      const updated = await gradeMutation.mutateAsync({
        assignmentId: item.assignment_id,
        submissionId: sub.id,
        payload: {
          grade: parsed,
          feedback: feedbackVal.trim() || null,
          is_draft: true,
        },
      });
      setRowNotice(
        isReleasedSubmission(updated)
          ? "Released grade updated."
          : "Saved as draft grade (hidden from student until released)."
      );
    } catch (err) {
      setRowError(formatSubmissionApiError(err, "Failed to save grade."));
    }
  };

  const handleRelease = async () => {
    setRowError(null);
    setRowNotice(null);
    if (sub.grade === null || sub.grade === undefined) {
      setRowError("Save a draft grade before releasing to the student.");
      return;
    }
    try {
      await releaseMutation.mutateAsync({
        assignmentId: item.assignment_id,
        submissionId: sub.id,
      });
      setRowNotice("Grade released and student notified.");
    } catch (err) {
      setRowError(formatSubmissionApiError(err, "Failed to release grade."));
    }
  };

  const studentLabel = sub.student_name || item.student_name || `Student #${sub.student_id}`;
  const initials = studentLabel
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-3">
      {item.reevaluation_reason ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-blue-900">
          <strong>Re-evaluation Requested:</strong> {item.reevaluation_reason}
        </div>
      ) : null}

      <div className="rounded-2xl border border-[#E5ECFA] bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F1FF] text-xs font-extrabold text-[#3478F6]">
              {initials || "S"}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#111B3A]">{studentLabel}</span>
                <Badge tone={badge.tone}>{badge.label}</Badge>
                {sub.is_late ? <Badge tone="red">Late</Badge> : null}
                {sub.verification_status === "PENDING" ? (
                  <Badge tone="amber">Physical Sign Pending</Badge>
                ) : sub.verification_status === "VERIFIED" ? (
                  <Badge tone="emerald">Verified</Badge>
                ) : null}
              </div>
              <p className="text-xs text-[#64748B] mt-0.5 truncate">
                {sub.student_email || item.student_email} &middot; Attempt #{sub.attempt_number} &middot;{" "}
                {new Date(sub.submitted_at).toLocaleString()}
              </p>
              {sub.file_name ? (
                <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E5ECFA] bg-[#F5F8FF] px-2.5 py-1 text-[11px] font-medium text-[#111B3A] max-w-full">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[#3478F6]" />
                  <span className="truncate max-w-[240px] sm:max-w-[320px]">
                    {sub.file_name} ({Math.max(1, Math.round(sub.file_size / 1024))} KB)
                  </span>
                </div>
              ) : null}
              {sub.notes ? (
                <p className="text-xs text-slate-600 mt-1.5 italic break-words [overflow-wrap:anywhere]">
                  &ldquo;{sub.notes}&rdquo;
                </p>
              ) : null}
            </div>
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
                  setFileError(null);
                  void downloadAuthenticatedFile(sub.download_url!, sub.file_name).catch((err) => {
                    if (isRevocationApiError(err)) {
                      invalidateSubmissionsRevocationCaches(qc, {
                        assignmentId: item.assignment_id,
                        submissionId: sub.id,
                      });
                    }
                    setFileError(formatSubmissionApiError(err, "Failed to download submission."));
                  });
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowVersions((prev) => !prev)}
            >
              <History className="h-3.5 w-3.5" />
              Versions
            </Button>
          </div>
        </div>

        {fileError ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {fileError}
          </p>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-xl border border-[#E5ECFA]/80 bg-[#F5F8FF]/65 p-3">
          <div className="sm:col-span-3">
            <Input
              id={`submission-score-${sub.id}`}
              label={`Score (/${maxMarks})`}
              type="number"
              step="0.5"
              min={0}
              max={maxMarks}
              value={gradeVal}
              onChange={(e) => setGradeVal(e.target.value)}
            />
          </div>
          <div className="sm:col-span-5">
            <Input
              id={`submission-feedback-${sub.id}`}
              label="Feedback"
              placeholder="Constructive comments..."
              value={feedbackVal}
              onChange={(e) => setFeedbackVal(e.target.value)}
            />
          </div>
          <div className="sm:col-span-4 flex flex-wrap items-center gap-2 sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={gradeMutation.isPending || releaseMutation.isPending}
              onClick={() => void handleSaveDraftGrade()}
            >
              {gradeMutation.isPending
                ? "Saving..."
                : released
                  ? "Update Grade"
                  : "Save Draft Grade"}
            </Button>
            {sub.grade !== null && sub.grade !== undefined && !released ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={releaseMutation.isPending || gradeMutation.isPending}
                onClick={() => void handleRelease()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {releaseMutation.isPending ? "Releasing..." : "Release Grade"}
              </Button>
            ) : null}
          </div>
        </div>

        {!released && sub.grade !== null && sub.grade !== undefined ? (
          <p className="text-[11px] text-blue-700 bg-blue-50/70 border border-blue-200/80 rounded-lg px-3 py-1.5">
            Draft grade ({sub.grade} / {maxMarks}) is saved privately. Students cannot see marks or feedback until released.
          </p>
        ) : released ? (
          <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-3 py-1.5">
            Released to student ({sub.grade} / {maxMarks}).
          </p>
        ) : null}

        {rowError ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {rowError}
          </p>
        ) : null}
        {rowNotice ? (
          <p role="status" className="text-xs font-medium text-emerald-700">
            {rowNotice}
          </p>
        ) : null}

        {showVersions ? <SubmissionVersionHistory submissionId={sub.id} /> : null}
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
  );
}

export function SubmissionInspectDialog({
  item,
  isTeacher,
  onClose,
  canPrevious = false,
  canNext = false,
  onPrevious,
  onNext,
  positionLabel,
}: SubmissionInspectDialogProps) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const detailQuery = useSubmissionDetail(item?.id ?? null, Boolean(item), user?.id);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    setPreviewOpen(false);
    setDownloadError(null);
  }, [item?.id]);

  if (!item) return null;

  const sub = detailQuery.data;
  const studentReleased = Boolean(sub && isReleasedSubmission(sub));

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
      {isTeacher && (onPrevious || onNext) ? (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2">
          <span className="text-xs font-medium text-slate-600">
            {positionLabel || "Submission navigation"}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!canPrevious}
              onClick={onPrevious}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!canNext}
              onClick={onNext}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

      {detailQuery.isLoading ? (
        <LoadingState message="Loading submission details..." />
      ) : detailQuery.isError ? (
        <ErrorState
          message={formatSubmissionApiError(
            detailQuery.error,
            "Unable to load submission details."
          )}
          onRetry={
            isRevocationApiError(detailQuery.error)
              ? undefined
              : () => void detailQuery.refetch()
          }
        />
      ) : !sub ? null : isTeacher ? (
        <TeacherInspectPanel key={sub.id} item={item} sub={sub} />
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200/80 bg-white/85 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone={studentReleased ? "emerald" : "amber"}>
                    {studentReleased ? "Released" : "Pending Review"}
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
                  <p className="text-xs text-slate-600 mt-1 italic break-words [overflow-wrap:anywhere]">
                    &ldquo;{sub.notes}&rdquo;
                  </p>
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
                        (err) => {
                          if (isRevocationApiError(err)) {
                            invalidateSubmissionsRevocationCaches(qc, { submissionId: sub.id });
                          }
                          setDownloadError(
                            formatSubmissionApiError(err, "Failed to download submission.")
                          );
                        }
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
              <p role="alert" className="text-xs font-medium text-red-600">
                {downloadError}
              </p>
            ) : null}

            {studentReleased ? (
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
              <SubmissionVersionHistory submissionId={sub.id} />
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
