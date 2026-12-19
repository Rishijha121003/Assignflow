import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  History,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import { SubmissionInspectDialog } from "../components/SubmissionInspectDialog";
import { useGlobalSubmissions } from "../hooks/useSubmissions";
import type { GlobalSubmissionItem } from "../types/submission";

function isPreviewable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".docx");
}

export function StudentSubmissionsPage() {
  const { user } = useAuth();
  const submissionsQuery = useGlobalSubmissions(true, user?.id);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [inspectTarget, setInspectTarget] = useState<GlobalSubmissionItem | null>(null);
  const [previewTarget, setPreviewTarget] = useState<GlobalSubmissionItem | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const submissions = useMemo(() => submissionsQuery.data ?? [], [submissionsQuery.data]);

  const counts = useMemo(() => {
    const total = submissions.length;
    const released = submissions.filter((s) => s.status === "released").length;
    const pendingReview = total - released;
    return { total, pendingReview, released };
  }, [submissions]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return submissions.filter((s) => {
      if (
        query &&
        !s.assignment_title.toLowerCase().includes(query) &&
        !s.class_name.toLowerCase().includes(query) &&
        !s.file_name.toLowerCase().includes(query)
      ) {
        return false;
      }
      if (statusFilter === "released" && s.status !== "released") return false;
      if (statusFilter === "pending_review" && s.status === "released") return false;
      if (statusFilter === "late" && !s.is_late) return false;
      return true;
    });
  }, [submissions, searchTerm, statusFilter]);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            My Submissions History
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            {counts.total} uploaded artifact{counts.total === 1 ? "" : "s"} ·{" "}
            {counts.pendingReview} awaiting release · {counts.released} graded
          </p>
        </div>
        <Link to="/assignments">
          <Button variant="soft" size="sm">
            Go to Assignments &rarr;
          </Button>
        </Link>
      </div>

      {/* Friendly compact summary pills */}
      <div className="flex flex-wrap gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E0F7E6] border border-[#E4E8F2] px-3.5 py-1.5 text-xs font-semibold text-[#116530] tabular-nums">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {counts.total} Submitted
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FCE9DC] border border-[#E4E8F2] px-3.5 py-1.5 text-xs font-semibold text-[#9A3D08] tabular-nums">
          <Clock className="h-3.5 w-3.5" />
          {counts.pendingReview} Pending Review
        </span>
        <Link
          to="/grades"
          className="inline-flex items-center gap-1.5 rounded-full bg-[#EAE8FE] border border-[#E4E8F2] px-3.5 py-1.5 text-xs font-semibold text-[#5B52E5] hover:bg-[#5B52E5] hover:text-white transition-colors tabular-nums"
        >
          <Award className="h-3.5 w-3.5" />
          {counts.released} Released Grades
        </Link>
      </div>

      <Card className="p-3.5 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by assignment, class, or filename..."
              aria-label="Search my submissions"
              className="h-10 w-full rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
          >
            <option value="all">All Submissions</option>
            <option value="pending_review">Pending Review</option>
            <option value="released">Released Grades</option>
            <option value="late">Late Submissions</option>
          </select>
        </div>
      </Card>

      {fileError ? (
        <div
          role="alert"
          className="rounded-[14px] border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {fileError}
        </div>
      ) : null}

      {submissionsQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading your submissions..." />
          </CardContent>
        </Card>
      ) : submissionsQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={submissionsQuery.error.message}
              onRetry={() => void submissionsQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No submissions found"
              description={
                submissions.length === 0
                  ? "Submit work from the Assignments page to track it here."
                  : "No submissions match your search or filter."
              }
              action={
                submissions.length === 0 ? (
                  <Link to="/assignments">
                    <Button variant="primary" size="sm">
                      Open Assignments
                    </Button>
                  </Link>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const isReleased = item.status === "released";
            return (
              <div
                key={item.id}
                className="rounded-[18px] border border-[#E4E8F2] bg-white p-5 flex flex-col justify-between gap-4 hover:-translate-y-0.5 hover:shadow-sm transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-medium text-[#5B52E5] bg-[#EAE8FE] px-2 py-0.5 rounded-full">
                        {item.class_name}
                      </span>
                      <h2 className="font-display text-[17px] font-semibold text-[#181A33] mt-1.5 break-words">
                        {item.assignment_title}
                      </h2>
                      <p className="text-xs text-[#5C6278] mt-0.5">
                        Attempt #{item.attempt_number} ·{" "}
                        {new Date(item.submitted_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.is_late ? <Badge tone="red">Late</Badge> : null}
                      <Badge tone={isReleased ? "mint" : "amber"}>
                        {isReleased ? "Released" : "Pending Review"}
                      </Badge>
                    </div>
                  </div>

                  <div className="rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB] px-3 py-2 flex items-center gap-2 text-xs">
                    <FileText className="h-4 w-4 text-[#5B52E5] shrink-0" />
                    <span className="font-mono font-medium text-[#181A33] truncate">
                      {item.file_name}
                    </span>
                    <span className="text-[#5C6278] shrink-0 ml-auto tabular-nums">
                      {Math.max(1, Math.round(item.file_size / 1024))} KB
                    </span>
                  </div>

                  {isReleased ? (
                    <div className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6]/65 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between font-semibold text-[#116530]">
                        <span>Released Grade</span>
                        <span className="font-mono tabular-nums">
                          {item.grade !== null ? `${item.grade} / ${item.max_marks}` : "Released"}
                        </span>
                      </div>
                      {item.feedback ? (
                        <p className="text-[#181A33] mt-1 line-clamp-2">{item.feedback}</p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-xs text-[#5C6278]">
                      Grade and feedback remain hidden until released by your instructor.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E4E8F2]">
                  <div className="flex items-center gap-1.5">
                    {item.preview_url && isPreviewable(item.file_name) ? (
                      <Button variant="ghost" size="sm" onClick={() => setPreviewTarget(item)}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                    ) : null}
                    {item.download_url ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setFileError(null);
                          void downloadAuthenticatedFile(item.download_url!, item.file_name).catch(
                            (err) =>
                              setFileError(
                                err instanceof Error ? err.message : "Failed to download file."
                              )
                          );
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                    ) : null}
                  </div>

                  <Button variant="soft" size="sm" onClick={() => setInspectTarget(item)}>
                    <History className="h-3.5 w-3.5" />
                    Details &amp; Versions
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SubmissionInspectDialog
        item={inspectTarget}
        isTeacher={false}
        onClose={() => setInspectTarget(null)}
      />

      <FilePreviewDialog
        open={Boolean(previewTarget)}
        title={previewTarget?.file_name ?? "Submission"}
        previewUrl={previewTarget?.preview_url ?? null}
        downloadUrl={previewTarget?.download_url ?? null}
        fileName={previewTarget?.file_name}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
