import { Award, CheckCircle2, Download, ExternalLink, FileText, History } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  useAssignmentSubmissions,
  useGradeSubmission,
  useReleaseAllGrades,
  useReleaseSingleGrade,
  useSubmissionVersions,
} from "../hooks/useAssignments";
import type { AssignmentResponse, SubmissionResponse } from "../types/assignment";

interface AssignmentSubmissionsDialogProps {
  assignment: AssignmentResponse | null;
  onClose: () => void;
}

export function SubmissionVersionList({ submissionId }: { submissionId: number }) {
  const { data, isLoading, isError } = useSubmissionVersions(submissionId, true);
  const [verError, setVerError] = useState<string | null>(null);

  if (isLoading) return <p className="text-xs text-slate-500 py-1">Loading version history...</p>;
  if (isError || !data?.length) return <p className="text-xs text-slate-500 py-1">No archived versions.</p>;

  return (
    <div className="mt-2 space-y-1.5 border-t border-slate-200/70 pt-2">
      {verError ? <p className="text-xs font-medium text-red-600">{verError}</p> : null}
      {data.map((ver) => (
        <div key={ver.id} className="flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="min-w-0 break-all">
            v{ver.version_number} &middot; {ver.file_name} ({Math.max(1, Math.round(ver.file_size / 1024))} KB)
          </span>
          {ver.download_url ? (
            <button
              type="button"
              onClick={() => {
                setVerError(null);
                void downloadAuthenticatedFile(ver.download_url!, ver.file_name).catch((err) =>
                  setVerError(err instanceof Error ? err.message : "Failed to download version.")
                );
              }}
              className="inline-flex min-h-11 sm:min-h-0 items-center px-2 sm:px-0 shrink-0 font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              Download
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function SubmissionGradeRow({
  assignmentId,
  maxMarks,
  submission,
}: {
  assignmentId: number;
  maxMarks: number;
  submission: SubmissionResponse;
}) {
  const gradeMutation = useGradeSubmission(assignmentId);
  const releaseMutation = useReleaseSingleGrade(assignmentId);
  const [gradeVal, setGradeVal] = useState<string>(
    submission.grade !== null && submission.grade !== undefined ? String(submission.grade) : ""
  );
  const [feedbackVal, setFeedbackVal] = useState<string>(submission.feedback ?? "");
  const [isDraft, setIsDraft] = useState<boolean>(submission.grading_status === "DRAFT");
  const [showVersions, setShowVersions] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowNotice, setRowNotice] = useState<string | null>(null);

  const handleSaveGrade = async () => {
    setRowError(null);
    setRowNotice(null);
    const parsed = Number(gradeVal);
    if (gradeVal.trim() === "" || Number.isNaN(parsed) || parsed < 0 || parsed > maxMarks) {
      setRowError(`Enter a numeric grade between 0 and ${maxMarks}.`);
      return;
    }
    try {
      await gradeMutation.mutateAsync({
        submissionId: submission.id,
        payload: {
          grade: parsed,
          feedback: feedbackVal.trim() || null,
          is_draft: isDraft,
        },
      });
      setRowNotice(isDraft ? "Saved as draft grade." : "Grade saved.");
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Failed to save grade.");
    }
  };

  const handleRelease = async () => {
    setRowError(null);
    setRowNotice(null);
    try {
      await releaseMutation.mutateAsync(submission.id);
      setRowNotice("Grade released to student.");
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Failed to release grade.");
    }
  };

  const gradeBadgeTone =
    submission.status === "released"
      ? "emerald"
      : submission.status === "graded"
        ? "blue"
        : "amber";

  const studentLabel = submission.student_name || `Student #${submission.student_id}`;
  const initials = studentLabel
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="rounded-2xl border border-[#E5ECFA] bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs hover:border-[#3478F6]/30 transition-colors">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F1FF] text-xs font-extrabold text-[#3478F6]">
            {initials || "S"}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-[#111B3A]">{studentLabel}</span>
              <Badge tone={gradeBadgeTone}>{submission.grading_status}</Badge>
              {submission.is_late ? <Badge tone="red">Late</Badge> : null}
              {submission.verification_status === "PENDING" ? (
                <Badge tone="amber">Physical Sign Pending</Badge>
              ) : submission.verification_status === "VERIFIED" ? (
                <Badge tone="emerald">Verified</Badge>
              ) : null}
            </div>
            <p className="text-xs text-[#64748B] mt-0.5 truncate">
              {submission.student_email} &middot; Attempt #{submission.attempt_number} &middot;{" "}
              {new Date(submission.submitted_at).toLocaleString()}
            </p>
            {submission.file_name ? (
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E5ECFA] bg-[#F5F8FF] px-2.5 py-1 text-[11px] font-medium text-[#111B3A] max-w-full">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#3478F6]" />
                <span className="truncate max-w-[240px] sm:max-w-[320px]">{submission.file_name}</span>
              </div>
            ) : null}
            {submission.notes ? (
              <p className="text-xs text-slate-600 mt-1.5 italic">&ldquo;{submission.notes}&rdquo;</p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {submission.preview_url &&
          (submission.file_name.toLowerCase().endsWith(".pdf") ||
            submission.file_name.toLowerCase().endsWith(".docx")) ? (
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
          {submission.download_url ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setRowError(null);
                void downloadAuthenticatedFile(submission.download_url!, submission.file_name).catch(
                  (err) =>
                    setRowError(
                      err instanceof Error ? err.message : "Failed to download submission."
                    )
                );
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

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-xl border border-[#E5ECFA]/80 bg-[#F5F8FF]/65 p-3">
        <div className="sm:col-span-3">
          <Input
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
            label="Feedback"
            placeholder="Constructive comments..."
            value={feedbackVal}
            onChange={(e) => setFeedbackVal(e.target.value)}
          />
        </div>
        <div className="sm:col-span-4 flex flex-wrap items-center gap-2 sm:justify-end">
          <label className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={isDraft}
              onChange={(e) => setIsDraft(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-[#3478F6]"
            />
            Draft
          </label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={gradeMutation.isPending}
            onClick={() => void handleSaveGrade()}
          >
            {gradeMutation.isPending ? "Saving..." : "Save Grade"}
          </Button>
          {submission.grade !== null && submission.status !== "released" ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={releaseMutation.isPending}
              onClick={() => void handleRelease()}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Release
            </Button>
          ) : null}
        </div>
      </div>

      {rowError ? <p className="text-xs font-medium text-red-600">{rowError}</p> : null}
      {rowNotice ? <p className="text-xs font-medium text-emerald-700">{rowNotice}</p> : null}
      {showVersions ? <SubmissionVersionList submissionId={submission.id} /> : null}
      <FilePreviewDialog
        open={previewOpen}
        title={submission.file_name}
        previewUrl={submission.preview_url}
        downloadUrl={submission.download_url}
        fileName={submission.file_name}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
}

export function AssignmentSubmissionsDialog({
  assignment,
  onClose,
}: AssignmentSubmissionsDialogProps) {
  const submissionsQuery = useAssignmentSubmissions(assignment?.id ?? null, Boolean(assignment));
  const releaseAllMutation = useReleaseAllGrades(assignment?.id ?? null);
  const [releaseMsg, setReleaseMsg] = useState<string | null>(null);

  if (!assignment) return null;

  const handleReleaseAll = async () => {
    setReleaseMsg(null);
    try {
      const res = await releaseAllMutation.mutateAsync();
      setReleaseMsg(res.message);
    } catch (err) {
      setReleaseMsg(err instanceof Error ? err.message : "Failed to release grades.");
    }
  };

  const totalCount = submissionsQuery.data?.length ?? 0;
  const releasedCount = submissionsQuery.data?.filter((s) => s.status === "released").length ?? 0;
  const pendingReleaseCount =
    submissionsQuery.data?.filter((s) => s.grade !== null && s.status !== "released").length ?? 0;

  return (
    <Dialog
      open={Boolean(assignment)}
      onClose={onClose}
      title={`Submissions — ${assignment.title}`}
      description={`${assignment.class_name || assignment.subject} · Max ${assignment.max_marks} marks`}
      className="flex flex-col max-w-4xl overflow-hidden"
      bodyClassName="flex-1 min-h-0 overflow-y-auto pr-1"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5ECFA] bg-[#F5F8FF]/85 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#111B3A]">
            <span className="rounded-full bg-white border border-[#E5ECFA] px-2.5 py-0.5">
              {totalCount} submission(s)
            </span>
            {totalCount > 0 ? (
              <>
                <span className="rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 text-emerald-700">
                  {releasedCount} released
                </span>
                {pendingReleaseCount > 0 ? (
                  <span className="rounded-full bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 text-[#3478F6]">
                    {pendingReleaseCount} ready to release
                  </span>
                ) : null}
              </>
            ) : null}
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={releaseAllMutation.isPending || pendingReleaseCount === 0}
            onClick={() => void handleReleaseAll()}
          >
            <Award className="h-4 w-4" />
            Release All Graded
          </Button>
        </div>

        {releaseMsg ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs font-medium text-emerald-800">
            {releaseMsg}
          </div>
        ) : null}

        {submissionsQuery.isLoading ? (
          <LoadingState message="Loading student submissions..." />
        ) : submissionsQuery.isError ? (
          <ErrorState
            message={submissionsQuery.error.message}
            onRetry={() => void submissionsQuery.refetch()}
          />
        ) : !submissionsQuery.data?.length ? (
          <EmptyState
            title="No submissions yet"
            description="Student PDF/DOCX submissions will appear here once submitted."
          />
        ) : (
          <div className="space-y-3">
            {submissionsQuery.data.map((sub) => (
              <SubmissionGradeRow
                key={sub.id}
                assignmentId={assignment.id}
                maxMarks={assignment.max_marks}
                submission={sub}
              />
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
