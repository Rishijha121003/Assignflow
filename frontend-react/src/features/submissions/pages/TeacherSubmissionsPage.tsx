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
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { SubmissionInspectDialog } from "../components/SubmissionInspectDialog";
import { useGlobalSubmissions } from "../hooks/useSubmissions";
import type { GlobalSubmissionItem } from "../types/submission";

function isPreviewable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".docx");
}

function getTeacherStatusBadge(item: GlobalSubmissionItem): {
  label: string;
  tone: "emerald" | "blue" | "amber";
} {
  if (item.status === "released") return { label: "Released", tone: "emerald" };
  if (item.status === "graded") return { label: "Draft", tone: "blue" };
  return { label: "Pending", tone: "amber" };
}

export function TeacherSubmissionsPage() {
  const submissionsQuery = useGlobalSubmissions(true);

  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [inspectTarget, setInspectTarget] = useState<GlobalSubmissionItem | null>(null);
  const [previewTarget, setPreviewTarget] = useState<GlobalSubmissionItem | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const submissions = useMemo(() => submissionsQuery.data ?? [], [submissionsQuery.data]);

  const classOptions = useMemo(() => {
    return Array.from(new Set(submissions.map((s) => s.class_name).filter(Boolean))).sort();
  }, [submissions]);

  const assignmentOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of submissions) {
      map.set(s.assignment_id, s.assignment_title);
    }
    return Array.from(map.entries());
  }, [submissions]);

  const stats = useMemo(() => {
    const total = submissions.length;
    const pending = submissions.filter((s) => s.status === "submitted").length;
    const draft = submissions.filter((s) => s.status === "graded").length;
    const released = submissions.filter((s) => s.status === "released").length;
    return { total, pending, draft, released };
  }, [submissions]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return submissions.filter((s) => {
      if (
        query &&
        !s.student_name.toLowerCase().includes(query) &&
        !s.student_email.toLowerCase().includes(query) &&
        !s.assignment_title.toLowerCase().includes(query) &&
        !s.class_name.toLowerCase().includes(query)
      ) {
        return false;
      }
      if (classFilter !== "all" && s.class_name !== classFilter) return false;
      if (assignmentFilter !== "all" && String(s.assignment_id) !== assignmentFilter) return false;
      if (statusFilter === "pending" && s.status !== "submitted") return false;
      if (statusFilter === "draft" && s.status !== "graded") return false;
      if (statusFilter === "released" && s.status !== "released") return false;
      if (statusFilter === "late" && !s.is_late) return false;
      return true;
    });
  }, [submissions, searchTerm, classFilter, assignmentFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Submissions
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Review, preview, grade, and release student submissions across all your assignments.
        </p>
        <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Submissions Summary">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Submissions</span>
            <FileText className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending Grading</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.pending}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Draft Graded</span>
            <ClipboardCheck className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.draft}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Released</span>
            <Award className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.released}</div>
        </Card>
      </section>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student or assignment..."
              aria-label="Search submissions"
              className="h-11 sm:h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            />
          </div>

          <select
            aria-label="Filter by class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Classes</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by assignment"
            value={assignmentFilter}
            onChange={(e) => setAssignmentFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Assignments</option>
            {assignmentOptions.map(([id, title]) => (
              <option key={id} value={String(id)}>
                {title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending Grading</option>
            <option value="draft">Draft Graded</option>
            <option value="released">Released</option>
            <option value="late">Late Only</option>
          </select>
        </div>
      </Card>

      {fileError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {fileError}
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          {submissionsQuery.isLoading ? (
            <LoadingState message="Loading submissions..." />
          ) : submissionsQuery.isError ? (
            <ErrorState
              message={submissionsQuery.error.message}
              onRetry={() => void submissionsQuery.refetch()}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No matching submissions"
              description={
                submissions.length === 0
                  ? "Student submissions across your assignments will appear here."
                  : "Try adjusting your search or filter criteria."
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Student</TableHeaderCell>
                      <TableHeaderCell>Assignment</TableHeaderCell>
                      <TableHeaderCell>Submitted</TableHeaderCell>
                      <TableHeaderCell>Grade</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {filtered.map((item) => {
                      const badge = getTeacherStatusBadge(item);
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="font-semibold text-slate-900">{item.student_name}</div>
                            <div className="text-xs text-slate-500">{item.student_email}</div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-slate-900">{item.assignment_title}</div>
                            <div className="text-xs text-slate-500">
                              {item.class_name} &middot; Attempt #{item.attempt_number}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                            {new Date(item.submitted_at).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="font-semibold text-slate-800">
                            {item.grade !== null ? `${item.grade} / ${item.max_marks}` : "—"}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge tone={badge.tone}>{badge.label}</Badge>
                              {item.is_late ? <Badge tone="red">Late</Badge> : null}
                              {item.reevaluation_id ? <Badge tone="blue">Re-eval</Badge> : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              {item.preview_url && isPreviewable(item.file_name) ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Preview ${item.file_name}`}
                                  onClick={() => setPreviewTarget(item)}
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              {item.download_url ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Download ${item.file_name}`}
                                  onClick={() => {
                                    setFileError(null);
                                    void downloadAuthenticatedFile(
                                      item.download_url!,
                                      item.file_name
                                    ).catch((err) =>
                                      setFileError(
                                        err instanceof Error
                                          ? err.message
                                          : "Failed to download submission."
                                      )
                                    );
                                  }}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setInspectTarget(item)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Grade / Details
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden space-y-3">
                {filtered.map((item) => {
                  const badge = getTeacherStatusBadge(item);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/80 bg-white/80 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {item.student_name}
                          </p>
                          <p className="text-xs text-slate-500 break-words [overflow-wrap:anywhere]">
                            {item.student_email}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 break-words [overflow-wrap:anywhere]">
                            {item.assignment_title} &middot; {item.class_name} &middot; Attempt #{item.attempt_number}
                          </p>
                        </div>
                        <div className="flex flex-wrap justify-end gap-1 shrink-0">
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                          {item.is_late ? <Badge tone="red">Late</Badge> : null}
                          {item.reevaluation_id ? <Badge tone="blue">Re-eval</Badge> : null}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>{new Date(item.submitted_at).toLocaleDateString()}</span>
                        <span className="font-semibold">
                          {item.grade !== null ? `${item.grade} / ${item.max_marks}` : "Ungraded"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setInspectTarget(item)}
                        >
                          Grade &amp; Versions
                        </Button>
                        {item.preview_url && isPreviewable(item.file_name) ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPreviewTarget(item)}
                          >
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
                              void downloadAuthenticatedFile(
                                item.download_url!,
                                item.file_name
                              ).catch((err) =>
                                setFileError(
                                  err instanceof Error
                                    ? err.message
                                    : "Failed to download submission."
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
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <SubmissionInspectDialog
        item={inspectTarget}
        isTeacher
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

