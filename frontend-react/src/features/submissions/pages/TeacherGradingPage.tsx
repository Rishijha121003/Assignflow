import { useQueryClient } from "@tanstack/react-query";
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  invalidateSubmissionsRevocationCaches,
  isRevocationApiError,
  useBulkReleaseSubmissions,
  useGlobalSubmissions,
  useGradeSubmission,
  useReleaseSingleSubmission,
  useSubmissionDetail,
} from "../hooks/useSubmissions";
import { formatSubmissionApiError } from "../services/submissionsApi";
import type { GlobalSubmissionItem } from "../types/submission";
import { SubmissionVersionHistory } from "../components/SubmissionVersionHistory";

type QueueTab = "all" | "pending" | "draft" | "released";

function isPreviewable(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".docx");
}

function isReleased(item: GlobalSubmissionItem): boolean {
  return item.status === "released" || item.grading_status === "RELEASED";
}

function isDraft(item: GlobalSubmissionItem): boolean {
  if (isReleased(item)) return false;
  return item.grading_status === "DRAFT" || item.status === "graded" || item.grade !== null;
}

export function TeacherGradingPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const submissionsQuery = useGlobalSubmissions(true, user?.id);
  const gradeMutation = useGradeSubmission();
  const releaseMutation = useReleaseSingleSubmission();
  const bulkReleaseMutation = useBulkReleaseSubmissions();

  const [tab, setTab] = useState<QueueTab>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [gradeVal, setGradeVal] = useState("");
  const [feedbackVal, setFeedbackVal] = useState("");
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelNotice, setPanelNotice] = useState<string | null>(null);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const submissions = useMemo(() => submissionsQuery.data ?? [], [submissionsQuery.data]);

  const counts = useMemo(() => {
    const pending = submissions.filter((s) => !isReleased(s) && !isDraft(s)).length;
    const draft = submissions.filter((s) => isDraft(s)).length;
    const released = submissions.filter((s) => isReleased(s)).length;
    return { all: submissions.length, pending, draft, released };
  }, [submissions]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return submissions.filter((s) => {
      if (tab === "pending" && (isReleased(s) || isDraft(s))) return false;
      if (tab === "draft" && !isDraft(s)) return false;
      if (tab === "released" && !isReleased(s)) return false;
      if (!q) return true;
      return (
        s.student_name.toLowerCase().includes(q) ||
        s.assignment_title.toLowerCase().includes(q) ||
        s.class_name.toLowerCase().includes(q)
      );
    });
  }, [submissions, tab, searchTerm]);

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId(null);
      return;
    }
    if (selectedId === null || !filtered.some((s) => s.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  const selectedItem = useMemo(
    () => submissions.find((s) => s.id === selectedId) ?? null,
    [submissions, selectedId]
  );

  const detailQuery = useSubmissionDetail(selectedId, Boolean(selectedId), user?.id);
  const activeDetail = detailQuery.data;

  useEffect(() => {
    setPanelError(null);
    setPanelNotice(null);
    if (activeDetail) {
      setGradeVal(
        activeDetail.grade !== null && activeDetail.grade !== undefined
          ? String(activeDetail.grade)
          : ""
      );
      setFeedbackVal(activeDetail.feedback ?? "");
    } else if (selectedItem) {
      setGradeVal(
        selectedItem.grade !== null && selectedItem.grade !== undefined
          ? String(selectedItem.grade)
          : ""
      );
      setFeedbackVal("");
    }
  }, [activeDetail, selectedItem]);

  const handleSaveDraft = async () => {
    if (!selectedItem) return;
    setPanelError(null);
    setPanelNotice(null);
    const maxMarks = activeDetail?.max_marks ?? selectedItem.max_marks ?? 100;
    const trimmed = gradeVal.trim();
    const parsed = Number(trimmed);
    if (
      trimmed === "" ||
      Number.isNaN(parsed) ||
      !Number.isFinite(parsed) ||
      parsed < 0 ||
      parsed > maxMarks
    ) {
      setPanelError(`Enter a numeric grade between 0 and ${maxMarks}.`);
      return;
    }
    try {
      const updated = await gradeMutation.mutateAsync({
        assignmentId: selectedItem.assignment_id,
        submissionId: selectedItem.id,
        payload: {
          grade: parsed,
          feedback: feedbackVal.trim() || null,
          is_draft: true,
        },
      });
      const releasedNow = updated.status === "released" || updated.grading_status === "RELEASED";
      setPanelNotice(
        releasedNow
          ? "Released grade updated."
          : "Saved as draft grade (hidden from student until released)."
      );
    } catch (err) {
      setPanelError(formatSubmissionApiError(err, "Failed to save grade."));
    }
  };

  const handleReleaseOne = async () => {
    if (!selectedItem) return;
    setPanelError(null);
    setPanelNotice(null);
    const currentGrade = activeDetail?.grade ?? selectedItem.grade;
    if (currentGrade === null || currentGrade === undefined) {
      setPanelError("Save a draft grade before releasing to the student.");
      return;
    }
    try {
      await releaseMutation.mutateAsync({
        assignmentId: selectedItem.assignment_id,
        submissionId: selectedItem.id,
      });
      setPanelNotice("Grade released and student notified.");
    } catch (err) {
      setPanelError(formatSubmissionApiError(err, "Failed to release grade."));
    }
  };

  const handleBulkReleaseDrafts = async () => {
    setBulkMessage(null);
    setBulkError(null);
    const drafts = submissions.filter((s) => isDraft(s));
    if (drafts.length === 0) {
      setBulkError("No draft grades are ready for release.");
      return;
    }
    const byAssignment = new Map<number, { title: string; ids: number[] }>();
    for (const d of drafts) {
      const group = byAssignment.get(d.assignment_id);
      if (group) {
        group.ids.push(d.id);
      } else {
        byAssignment.set(d.assignment_id, { title: d.assignment_title, ids: [d.id] });
      }
    }
    let releasedTotal = 0;
    const failures: string[] = [];
    for (const [assignmentId, group] of byAssignment.entries()) {
      try {
        const res = await bulkReleaseMutation.mutateAsync({
          assignmentId,
          submissionIds: group.ids,
        });
        releasedTotal += res.released_count;
      } catch (err) {
        failures.push(
          `${group.title}: ${formatSubmissionApiError(err, "Failed to release grades.")}`
        );
      }
    }
    if (releasedTotal > 0) {
      setBulkMessage(
        `Released ${releasedTotal} draft grade${releasedTotal === 1 ? "" : "s"}. Students have been notified.`
      );
    }
    if (failures.length > 0) {
      setBulkError(failures.join(" | "));
    }
  };

  const maxMarks = activeDetail?.max_marks ?? selectedItem?.max_marks ?? 100;
  const selectedReleased = selectedItem ? isReleased(selectedItem) : false;
  const selectedDraft = selectedItem ? isDraft(selectedItem) : false;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Grading Queue
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            {counts.pending} pending evaluation{counts.pending === 1 ? "" : "s"} · {counts.draft}{" "}
            draft grade{counts.draft === 1 ? "" : "s"} ready for release
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          disabled={counts.draft === 0 || bulkReleaseMutation.isPending}
          onClick={() => void handleBulkReleaseDrafts()}
        >
          <Award className="h-4 w-4" />
          {bulkReleaseMutation.isPending
            ? "Releasing..."
            : `Release ${counts.draft} Draft Grade${counts.draft === 1 ? "" : "s"}`}
        </Button>
      </div>

      {bulkMessage ? (
        <div
          role="status"
          className="rounded-[14px] border border-[#116530]/20 bg-[#E0F7E6] px-4 py-2.5 text-xs font-medium text-[#116530]"
        >
          {bulkMessage}
        </div>
      ) : null}

      {bulkError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {bulkError}
        </div>
      ) : null}

      {submissionsQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading grading queue..." />
          </CardContent>
        </Card>
      ) : submissionsQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={formatSubmissionApiError(
                submissionsQuery.error,
                "Unable to load grading queue."
              )}
              onRetry={() => void submissionsQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : submissions.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="Grading queue is clear"
              description="Student submissions ready for evaluation will appear here."
              icon={<ClipboardCheck className="h-6 w-6" />}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
          {/* Left Queue Column */}
          <Card className="flex flex-col gap-3.5">
            <div className="relative">
              <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search student or assignment..."
                aria-label="Search grading queue"
                className="h-10 w-full rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-full bg-[#EEF1F8] p-1">
              {(
                [
                  ["all", `All (${counts.all})`],
                  ["pending", `Pending (${counts.pending})`],
                  ["draft", `Draft (${counts.draft})`],
                  ["released", `Released (${counts.released})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`flex-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    tab === key
                      ? "bg-[#5B52E5] text-white"
                      : "text-[#5C6278] hover:text-[#181A33]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-[560px] overflow-y-auto pr-0.5">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#5C6278]">
                  No submissions match this filter.
                </p>
              ) : (
                filtered.map((item) => {
                  const released = isReleased(item);
                  const draft = isDraft(item);
                  const isActive = item.id === selectedId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left rounded-[14px] border p-3 transition-all cursor-pointer ${
                        isActive
                          ? "border-[#5B52E5] bg-[#EAE8FE]/60 shadow-2xs"
                          : "border-[#E4E8F2] bg-[#F4F6FB]/60 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-sm font-semibold text-[#181A33] truncate">
                            {item.student_name}
                          </p>
                          <p className="text-xs text-[#5C6278] truncate">
                            {item.class_name} · {item.assignment_title}
                          </p>
                        </div>
                        <Badge tone={released ? "mint" : draft ? "blue" : "amber"}>
                          {released
                            ? item.grade !== null
                              ? `${item.grade}/${item.max_marks}`
                              : "Released"
                            : draft
                            ? "Draft"
                            : "Pending"}
                        </Badge>
                      </div>
                      <p className="text-[11px] font-mono text-[#5C6278] mt-1.5">
                        Attempt #{item.attempt_number} ·{" "}
                        {new Date(item.submitted_at).toLocaleDateString()}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </Card>

          {/* Right Evaluation & Marks Panel */}
          <Card className="min-h-[420px]">
            {!selectedItem ? (
              <EmptyState
                title="Select a submission"
                description="Choose a student submission from the queue on the left to inspect files, enter marks, and release grades."
                icon={<Clock className="h-6 w-6" />}
              />
            ) : detailQuery.isLoading ? (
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
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E4E8F2]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] bg-[#EAE8FE] text-[#5B52E5] px-2 py-0.5 rounded-full">
                        {selectedItem.class_name}
                      </span>
                      <Badge tone={selectedReleased ? "mint" : selectedDraft ? "blue" : "amber"}>
                        {selectedReleased
                          ? "Released"
                          : selectedDraft
                          ? "Draft Grade"
                          : "Pending Review"}
                      </Badge>
                      {selectedItem.is_late ? <Badge tone="red">Late</Badge> : null}
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#181A33] mt-2 break-words">
                      {selectedItem.student_name} — {selectedItem.assignment_title}
                    </h2>
                    <p className="text-xs text-[#5C6278] mt-0.5">
                      {selectedItem.student_email} · Attempt #
                      {activeDetail?.attempt_number ?? selectedItem.attempt_number} · Submitted{" "}
                      {new Date(activeDetail?.submitted_at ?? selectedItem.submitted_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-[14px] bg-[#F4F6FB] border border-[#E4E8F2] px-4 py-2 text-right">
                    <span className="block text-[11px] text-[#5C6278]">Score</span>
                    <span className="font-display text-2xl font-bold text-[#181A33] tabular-nums">
                      {activeDetail?.grade ?? selectedItem.grade ?? "—"} / {maxMarks}
                    </span>
                  </div>
                </div>

                {/* Artifact Preview & Download */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#5B52E5] border border-[#E4E8F2]">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#181A33] truncate">
                        {activeDetail?.file_name ?? selectedItem.file_name}
                      </p>
                      <p className="text-xs text-[#5C6278] font-mono tabular-nums">
                        {Math.max(
                          1,
                          Math.round((activeDetail?.file_size ?? selectedItem.file_size) / 1024)
                        )}{" "}
                        KB
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(activeDetail?.preview_url ?? selectedItem.preview_url) &&
                    isPreviewable(activeDetail?.file_name ?? selectedItem.file_name) ? (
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
                    {(activeDetail?.download_url ?? selectedItem.download_url) ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setPanelError(null);
                          void downloadAuthenticatedFile(
                            (activeDetail?.download_url ?? selectedItem.download_url)!,
                            activeDetail?.file_name ?? selectedItem.file_name
                          ).catch((err) => {
                            if (isRevocationApiError(err)) {
                              invalidateSubmissionsRevocationCaches(qc, {
                                assignmentId: selectedItem.assignment_id,
                                submissionId: selectedItem.id,
                              });
                            }
                            setPanelError(
                              formatSubmissionApiError(err, "Failed to download file.")
                            );
                          });
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Grading Form */}
                <div className="space-y-4">
                  <div className="max-w-xs">
                    <Input
                      id="grading-page-score"
                      label={`Marks (0 – ${maxMarks})`}
                      type="number"
                      step="0.5"
                      min={0}
                      max={maxMarks}
                      value={gradeVal}
                      onChange={(e) => setGradeVal(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="grading-page-feedback"
                      className="text-xs font-semibold text-[#181A33]"
                    >
                      Teacher Feedback
                    </label>
                    <textarea
                      id="grading-page-feedback"
                      rows={4}
                      value={feedbackVal}
                      onChange={(e) => setFeedbackVal(e.target.value)}
                      placeholder="Write constructive feedback for the student..."
                      className="w-full rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3.5 py-2.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5] focus:ring-3 focus:ring-[#5B52E5]/15"
                    />
                  </div>

                  {panelError ? (
                    <div
                      role="alert"
                      className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                    >
                      {panelError}
                    </div>
                  ) : null}
                  {panelNotice ? (
                    <div
                      role="status"
                      className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6] px-3.5 py-2.5 text-xs font-medium text-[#116530]"
                    >
                      {panelNotice}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E4E8F2]">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={gradeMutation.isPending || releaseMutation.isPending}
                      onClick={() => void handleSaveDraft()}
                    >
                      {gradeMutation.isPending
                        ? "Saving..."
                        : selectedReleased
                        ? "Update Grade"
                        : "Save as Draft"}
                    </Button>
                    {!selectedReleased ? (
                      <Button
                        type="button"
                        variant="primary"
                        disabled={
                          releaseMutation.isPending ||
                          gradeMutation.isPending ||
                          (activeDetail?.grade === null && selectedItem.grade === null)
                        }
                        onClick={() => void handleReleaseOne()}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {releaseMutation.isPending ? "Releasing..." : "Release Individual Grade"}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Version History */}
                <div className="pt-3 border-t border-[#E4E8F2] space-y-2">
                  <p className="text-xs font-semibold text-[#181A33]">Submission Version History</p>
                  <SubmissionVersionHistory submissionId={selectedItem.id} />
                </div>

                <FilePreviewDialog
                  open={previewOpen}
                  title={activeDetail?.file_name ?? selectedItem.file_name}
                  previewUrl={activeDetail?.preview_url ?? selectedItem.preview_url}
                  downloadUrl={activeDetail?.download_url ?? selectedItem.download_url}
                  fileName={activeDetail?.file_name ?? selectedItem.file_name}
                  onClose={() => setPreviewOpen(false)}
                />
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
