import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  History,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import { SubmissionInspectDialog } from "../components/SubmissionInspectDialog";
import { useGlobalSubmissions } from "../hooks/useSubmissions";
import type { GlobalSubmissionItem } from "../types/submission";

function isPreviewable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".docx");
}

export function StudentSubmissionsPage() {
  const submissionsQuery = useGlobalSubmissions(true);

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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            My Submissions
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track submitted work, version history, and released grades across your classes.
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>
        <Link to="/assignments">
          <Button variant="secondary" size="sm">
            Go to Assignments &rarr;
          </Button>
        </Link>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="My Submissions Overview">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Submitted</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending Review</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.pendingReview}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Released Grades</span>
            <Award className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.released}</div>
        </Card>
      </section>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by assignment, class, or filename..."
              aria-label="Search my submissions"
              className="h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Submissions</option>
            <option value="pending_review">Pending Review</option>
            <option value="released">Released Grades</option>
            <option value="late">Late Submissions</option>
          </select>
        </div>
      </Card>

      {fileError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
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
              <Card key={item.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-slate-900 truncate">
                        {item.assignment_title}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.class_name} &middot; Attempt #{item.attempt_number}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.is_late ? <Badge tone="red">Late</Badge> : null}
                      <Badge tone={isReleased ? "emerald" : "amber"}>
                        {isReleased ? "Released" : "Pending Review"}
                      </Badge>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    File: <span className="font-medium text-slate-800">{item.file_name}</span> (
                    {Math.max(1, Math.round(item.file_size / 1024))} KB) &middot;{" "}
                    {new Date(item.submitted_at).toLocaleString()}
                  </p>

                  {isReleased ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/75 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between font-bold text-emerald-900">
                        <span>Released Grade</span>
                        <span>
                          {item.grade !== null ? `${item.grade} / ${item.max_marks}` : "Released"}
                        </span>
                      </div>
                      {item.feedback ? (
                        <p className="text-slate-700 mt-1 line-clamp-2">{item.feedback}</p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Grade and feedback remain hidden until released by your instructor.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <div className="flex items-center gap-2">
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

                  <Button variant="secondary" size="sm" onClick={() => setInspectTarget(item)}>
                    <History className="h-3.5 w-3.5" />
                    Details &amp; Versions
                  </Button>
                </div>
              </Card>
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
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}

