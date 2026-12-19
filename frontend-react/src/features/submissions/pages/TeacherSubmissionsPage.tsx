import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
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
import { useInRouterContext, useSearchParams, type SetURLSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAssignmentClasses, useAssignmentsList } from "@/features/assignments/hooks/useAssignments";
import type { AssignmentResponse, ClassOption } from "@/features/assignments/types/assignment";
import { useAuth } from "@/features/auth/useAuth";
import { useTeachingAssignments } from "@/features/institution/hooks/useInstitution";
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
import {
  invalidateSubmissionsRevocationCaches,
  isRevocationApiError,
  useBulkReleaseSubmissions,
  useGlobalSubmissions,
} from "../hooks/useSubmissions";
import { formatSubmissionApiError } from "../services/submissionsApi";
import type { GlobalSubmissionItem } from "../types/submission";

function isPreviewable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".docx");
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const num = Number(raw.trim());
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function isReleasedSubmission(item: GlobalSubmissionItem): boolean {
  return item.status === "released" || item.grading_status === "RELEASED";
}

function isDraftGradedSubmission(item: GlobalSubmissionItem): boolean {
  if (isReleasedSubmission(item)) return false;
  return item.grading_status === "DRAFT" || item.status === "graded" || item.grade !== null;
}

function getTeacherStatusBadge(item: GlobalSubmissionItem): {
  label: string;
  tone: "emerald" | "blue" | "amber";
} {
  if (isReleasedSubmission(item)) return { label: "Released", tone: "emerald" };
  if (isDraftGradedSubmission(item)) return { label: "Draft", tone: "blue" };
  return { label: "Pending", tone: "amber" };
}

interface AuthorizedClassEntry {
  id: number;
  name: string;
}

interface AuthorizedAssignmentEntry {
  id: number;
  title: string;
  classId: number | null;
  className: string | null;
}

function TeacherSubmissionsContent({
  searchParams,
  setSearchParams,
}: {
  searchParams: URLSearchParams;
  setSearchParams?: SetURLSearchParams;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const submissionsQuery = useGlobalSubmissions(true, user?.id);
  const assignmentsQuery = useAssignmentsList(true);
  const classesQuery = useAssignmentClasses(true);
  const teachingAssignmentsQuery = useTeachingAssignments(true);
  const bulkReleaseMutation = useBulkReleaseSubmissions();

  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [inspectSnapshot, setInspectSnapshot] = useState<GlobalSubmissionItem | null>(null);
  const [previewTarget, setPreviewTarget] = useState<GlobalSubmissionItem | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [deepLinkWarning, setDeepLinkWarning] = useState<string | null>(null);
  const [bulkReleaseNotice, setBulkReleaseNotice] = useState<string | null>(null);
  const [bulkReleaseError, setBulkReleaseError] = useState<string | null>(null);

  const submissions = useMemo(() => submissionsQuery.data ?? [], [submissionsQuery.data]);
  const assignments: AssignmentResponse[] = useMemo(
    () => assignmentsQuery.data ?? [],
    [assignmentsQuery.data]
  );
  const classes: ClassOption[] = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const teachingAssignments = useMemo(
    () => teachingAssignmentsQuery.data ?? [],
    [teachingAssignmentsQuery.data]
  );

  const authorizedClasses = useMemo<AuthorizedClassEntry[]>(() => {
    const byId = new Map<number, string>();
    for (const cls of classes) {
      byId.set(cls.id, cls.name);
    }
    for (const cst of teachingAssignments) {
      if (!byId.has(cst.class_id)) {
        byId.set(cst.class_id, cst.class_name ?? `Class #${cst.class_id}`);
      }
    }
    return Array.from(byId.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [classes, teachingAssignments]);

  const authorizedAssignments = useMemo<AuthorizedAssignmentEntry[]>(() => {
    const byId = new Map<number, AuthorizedAssignmentEntry>();
    for (const a of assignments) {
      byId.set(a.id, {
        id: a.id,
        title: a.title,
        classId: a.class_id ?? null,
        className: a.class_name ?? null,
      });
    }
    if (!assignmentsQuery.isSuccess) {
      for (const sub of submissions) {
        if (!byId.has(sub.assignment_id)) {
          const matchedClass = authorizedClasses.find((c) => c.name === sub.class_name);
          byId.set(sub.assignment_id, {
            id: sub.assignment_id,
            title: sub.assignment_title,
            classId: matchedClass?.id ?? null,
            className: sub.class_name || null,
          });
        }
      }
    }
    return Array.from(byId.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [assignments, assignmentsQuery.isSuccess, submissions, authorizedClasses]);

  const assignmentById = useMemo(() => {
    const map = new Map<number, AuthorizedAssignmentEntry>();
    for (const entry of authorizedAssignments) {
      map.set(entry.id, entry);
    }
    return map;
  }, [authorizedAssignments]);

  const rawClassParam = searchParams.get("class_id");
  const rawAssignmentParam = searchParams.get("assignment_id");

  const filtersReady =
    !submissionsQuery.isLoading &&
    !assignmentsQuery.isLoading &&
    !classesQuery.isLoading &&
    !teachingAssignmentsQuery.isLoading;

  useEffect(() => {
    if (!filtersReady) return;
    if (rawClassParam === null && rawAssignmentParam === null) {
      setClassFilter("all");
      setAssignmentFilter("all");
      setDeepLinkWarning(null);
      return;
    }

    const warnings: string[] = [];
    let resolvedClass = "all";
    if (rawClassParam !== null && rawClassParam.trim() !== "") {
      const parsedClass = parsePositiveInt(rawClassParam);
      if (parsedClass !== null && authorizedClasses.some((c) => c.id === parsedClass)) {
        resolvedClass = String(parsedClass);
      } else {
        warnings.push(
          "The requested class filter is invalid, deleted, or no longer assigned to you."
        );
      }
    }

    let resolvedAssignment = "all";
    if (rawAssignmentParam !== null && rawAssignmentParam.trim() !== "") {
      const parsedAssignment = parsePositiveInt(rawAssignmentParam);
      const matched =
        parsedAssignment !== null ? assignmentById.get(parsedAssignment) : undefined;
      if (!matched) {
        warnings.push(
          "The requested assignment filter is invalid, deleted, or no longer authorized for you."
        );
      } else if (
        resolvedClass !== "all" &&
        matched.classId !== null &&
        String(matched.classId) !== resolvedClass
      ) {
        warnings.push(
          "The requested assignment does not belong to the selected class and was cleared."
        );
      } else {
        resolvedAssignment = String(matched.id);
      }
    }

    setClassFilter(resolvedClass);
    setAssignmentFilter(resolvedAssignment);
    setDeepLinkWarning(warnings.length > 0 ? warnings.join(" ") : null);
  }, [
    filtersReady,
    rawClassParam,
    rawAssignmentParam,
    authorizedClasses,
    assignmentById,
  ]);

  const syncUrlParams = (nextClass: string, nextAssignment: string) => {
    if (!setSearchParams) return;
    const next = new URLSearchParams(searchParams);
    if (nextClass !== "all") {
      next.set("class_id", nextClass);
    } else {
      next.delete("class_id");
    }
    if (nextAssignment !== "all") {
      next.set("assignment_id", nextAssignment);
    } else {
      next.delete("assignment_id");
    }
    setSearchParams(next, { replace: true });
  };

  const handleClassFilterChange = (nextClass: string) => {
    setDeepLinkWarning(null);
    setClassFilter(nextClass);
    let nextAssignment = assignmentFilter;
    if (nextAssignment !== "all" && nextClass !== "all") {
      const matched = assignmentById.get(Number(nextAssignment));
      if (matched && matched.classId !== null && String(matched.classId) !== nextClass) {
        nextAssignment = "all";
        setAssignmentFilter("all");
      }
    }
    syncUrlParams(nextClass, nextAssignment);
  };

  const handleAssignmentFilterChange = (nextAssignment: string) => {
    setDeepLinkWarning(null);
    setAssignmentFilter(nextAssignment);
    syncUrlParams(classFilter, nextAssignment);
  };

  const assignmentOptionsForSelect = useMemo(() => {
    if (classFilter === "all") return authorizedAssignments;
    return authorizedAssignments.filter(
      (a) => a.classId === null || String(a.classId) === classFilter
    );
  }, [authorizedAssignments, classFilter]);

  const authorizedSubmissions = useMemo(() => {
    // Defense-in-depth: if assignments metadata is loaded, exclude stale cached submissions
    // whose assignment is no longer in the teacher's authorized assignment set.
    if (assignmentsQuery.isSuccess) {
      const allowedIds = new Set(assignments.map((a) => a.id));
      return submissions.filter((s) => allowedIds.has(s.assignment_id));
    }
    return submissions;
  }, [submissions, assignments, assignmentsQuery.isSuccess]);

  const stats = useMemo(() => {
    const total = authorizedSubmissions.length;
    const pending = authorizedSubmissions.filter(
      (s) => !isReleasedSubmission(s) && !isDraftGradedSubmission(s)
    ).length;
    const draft = authorizedSubmissions.filter((s) => isDraftGradedSubmission(s)).length;
    const released = authorizedSubmissions.filter((s) => isReleasedSubmission(s)).length;
    return { total, pending, draft, released };
  }, [authorizedSubmissions]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const selectedClassObj =
      classFilter !== "all"
        ? authorizedClasses.find((c) => String(c.id) === classFilter)
        : undefined;

    return authorizedSubmissions.filter((s) => {
      if (
        query &&
        !s.student_name.toLowerCase().includes(query) &&
        !s.student_email.toLowerCase().includes(query) &&
        !s.assignment_title.toLowerCase().includes(query) &&
        !s.class_name.toLowerCase().includes(query)
      ) {
        return false;
      }
      if (classFilter !== "all") {
        const assignmentMeta = assignmentById.get(s.assignment_id);
        if (assignmentMeta && assignmentMeta.classId !== null) {
          if (String(assignmentMeta.classId) !== classFilter) return false;
        } else if (selectedClassObj && s.class_name !== selectedClassObj.name) {
          return false;
        }
      }
      if (assignmentFilter !== "all" && String(s.assignment_id) !== assignmentFilter) {
        return false;
      }
      if (statusFilter === "pending" && (isReleasedSubmission(s) || isDraftGradedSubmission(s))) {
        return false;
      }
      if (statusFilter === "draft" && !isDraftGradedSubmission(s)) return false;
      if (statusFilter === "released" && !isReleasedSubmission(s)) return false;
      if (statusFilter === "late" && !s.is_late) return false;
      return true;
    });
  }, [
    authorizedSubmissions,
    searchTerm,
    classFilter,
    assignmentFilter,
    statusFilter,
    authorizedClasses,
    assignmentById,
  ]);

  useEffect(() => {
    const eligibleIds = new Set(
      filtered.filter((s) => isDraftGradedSubmission(s)).map((s) => s.id)
    );
    setSelectedIds((prev) => {
      const next = prev.filter((id) => eligibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filtered]);

  const inspectIndex = useMemo(() => {
    if (!inspectSnapshot) return -1;
    return filtered.findIndex((s) => s.id === inspectSnapshot.id);
  }, [filtered, inspectSnapshot]);

  // Retain the open snapshot if background revocation refreshes `filtered` to empty
  // so the user still sees the 403/404 ErrorState inside the inspect dialog until closed.
  const inspectTarget = inspectIndex >= 0 ? filtered[inspectIndex] : inspectSnapshot;

  const bulkSummary = useMemo(() => {
    const eligible = filtered.filter((s) => isDraftGradedSubmission(s));
    const alreadyReleased = filtered.filter((s) => isReleasedSubmission(s));
    const ungraded = filtered.filter(
      (s) => !isDraftGradedSubmission(s) && !isReleasedSubmission(s)
    );
    const selectedSet = new Set(selectedIds);
    const targets = selectedIds.length > 0
      ? eligible.filter((s) => selectedSet.has(s.id))
      : eligible;
    return { eligible, alreadyReleased, ungraded, targets };
  }, [filtered, selectedIds]);

  const allEligibleSelected =
    bulkSummary.eligible.length > 0 &&
    bulkSummary.eligible.every((s) => selectedIds.includes(s.id));

  const toggleSelectSubmission = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllEligible = () => {
    if (allEligibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(bulkSummary.eligible.map((s) => s.id));
    }
  };

  const handleBulkRelease = async () => {
    setBulkReleaseNotice(null);
    setBulkReleaseError(null);
    if (bulkSummary.targets.length === 0) {
      setBulkReleaseError("No draft-graded submissions are eligible for release.");
      return;
    }

    const byAssignment = new Map<number, { title: string; submissionIds: number[] }>();
    for (const sub of bulkSummary.targets) {
      const existing = byAssignment.get(sub.assignment_id);
      if (existing) {
        existing.submissionIds.push(sub.id);
      } else {
        byAssignment.set(sub.assignment_id, {
          title: sub.assignment_title,
          submissionIds: [sub.id],
        });
      }
    }

    let releasedTotal = 0;
    const failures: string[] = [];

    for (const [assignmentId, group] of byAssignment.entries()) {
      try {
        const res = await bulkReleaseMutation.mutateAsync({
          assignmentId,
          submissionIds: group.submissionIds,
        });
        releasedTotal += res.released_count;
      } catch (err) {
        failures.push(
          `${group.title}: ${formatSubmissionApiError(err, "Failed to release grades.")}`
        );
      }
    }

    if (releasedTotal > 0) {
      setBulkReleaseNotice(
        `Released ${releasedTotal} graded submission${releasedTotal === 1 ? "" : "s"}. Students have been notified.`
      );
      setSelectedIds([]);
    } else if (failures.length === 0) {
      setBulkReleaseNotice("No eligible draft-graded submissions were pending release.");
      setSelectedIds([]);
    }

    if (failures.length > 0) {
      setBulkReleaseError(
        releasedTotal > 0
          ? `Some assignments failed to release: ${failures.join(" | ")}`
          : failures.join(" | ")
      );
    }
  };

  const handleDownload = (item: GlobalSubmissionItem) => {
    if (!item.download_url) return;
    setFileError(null);
    void downloadAuthenticatedFile(item.download_url, item.file_name).catch((err) => {
      if (isRevocationApiError(err)) {
        invalidateSubmissionsRevocationCaches(qc, {
          assignmentId: item.assignment_id,
          submissionId: item.id,
        });
      }
      setFileError(formatSubmissionApiError(err, "Failed to download submission."));
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
          Submissions
        </h1>
        <p className="text-sm text-[#5C6278] mt-0.5">
          Review, preview, grade, and release student submissions across your authorized assignments.
        </p>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Submissions Summary">
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#EAE8FE] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Total Submissions</span>
            <div className="font-display text-[28px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.total}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#5B52E5]">
            <FileText className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#FCE9DC] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Pending Grading</span>
            <div className="font-display text-[28px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.pending}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#E9782D]">
            <Clock className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#E1F2FE] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Draft Graded</span>
            <div className="font-display text-[28px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.draft}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#4A80E8]">
            <ClipboardCheck className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#E0F7E6] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Released</span>
            <div className="font-display text-[28px] font-bold text-[#116530] tabular-nums mt-0.5">
              {stats.released}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#116530]">
            <Award className="h-5 w-5" />
          </span>
        </div>
      </section>

      {deepLinkWarning ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs font-medium text-amber-900"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{deepLinkWarning}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDeepLinkWarning(null);
              handleClassFilterChange("all");
              syncUrlParams("all", "all");
            }}
          >
            Reset Filters
          </Button>
        </div>
      ) : null}

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student or assignment..."
              aria-label="Search submissions"
              className="h-10 w-full rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
            />
          </div>

          <select
            aria-label="Filter by class"
            value={classFilter}
            onChange={(e) => handleClassFilterChange(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
          >
            <option value="all">All Classes</option>
            {authorizedClasses.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by assignment"
            value={assignmentFilter}
            onChange={(e) => handleAssignmentFilterChange(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
          >
            <option value="all">All Assignments</option>
            {assignmentOptionsForSelect.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending Grading</option>
            <option value="draft">Draft Graded</option>
            <option value="released">Released</option>
            <option value="late">Late Only</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
            <span className="rounded-full bg-white border border-blue-200 px-2.5 py-0.5 text-blue-700">
              {bulkSummary.eligible.length} draft ready
            </span>
            <span className="rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-emerald-700">
              {bulkSummary.alreadyReleased.length} already released
            </span>
            <span className="rounded-full bg-white border border-amber-200 px-2.5 py-0.5 text-amber-800">
              {bulkSummary.ungraded.length} ungraded
            </span>
            {selectedIds.length > 0 ? (
              <span className="text-[#3478F6]">{selectedIds.length} selected</span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {bulkSummary.eligible.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={toggleSelectAllEligible}
              >
                {allEligibleSelected ? "Clear Selection" : "Select All Drafts"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={bulkReleaseMutation.isPending || bulkSummary.targets.length === 0}
              onClick={() => void handleBulkRelease()}
            >
              <Award className="h-3.5 w-3.5" />
              {bulkReleaseMutation.isPending
                ? "Releasing..."
                : selectedIds.length > 0
                  ? `Release Selected (${bulkSummary.targets.length})`
                  : `Bulk Release Drafts (${bulkSummary.eligible.length})`}
            </Button>
          </div>
        </div>
      </Card>

      {bulkReleaseNotice ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          {bulkReleaseNotice}
        </div>
      ) : null}

      {bulkReleaseError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {bulkReleaseError}
        </div>
      ) : null}

      {fileError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {fileError}
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          {submissionsQuery.isLoading ? (
            <LoadingState message="Loading submissions..." />
          ) : submissionsQuery.isError ? (
            <ErrorState
              message={formatSubmissionApiError(
                submissionsQuery.error,
                "Unable to load submissions."
              )}
              onRetry={() => void submissionsQuery.refetch()}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No matching submissions"
              description={
                authorizedSubmissions.length === 0
                  ? "Student submissions across your authorized assignments will appear here."
                  : "Try adjusting your search or filter criteria."
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell className="w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all eligible draft submissions"
                          checked={allEligibleSelected}
                          disabled={bulkSummary.eligible.length === 0}
                          onChange={toggleSelectAllEligible}
                          className="h-4 w-4 rounded border-slate-300 accent-[#3478F6]"
                        />
                      </TableHeaderCell>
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
                      const isEligibleDraft = isDraftGradedSubmission(item);
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <input
                              type="checkbox"
                              aria-label={`Select submission from ${item.student_name}`}
                              checked={selectedIds.includes(item.id)}
                              disabled={!isEligibleDraft}
                              onChange={() => toggleSelectSubmission(item.id)}
                              className="h-4 w-4 rounded border-slate-300 accent-[#3478F6] disabled:opacity-40"
                            />
                          </TableCell>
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
                                  onClick={() => handleDownload(item)}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setInspectSnapshot(item)}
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
                  const isEligibleDraft = isDraftGradedSubmission(item);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/80 bg-white/80 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Select submission card from ${item.student_name}`}
                            checked={selectedIds.includes(item.id)}
                            disabled={!isEligibleDraft}
                            onChange={() => toggleSelectSubmission(item.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#3478F6] disabled:opacity-40 shrink-0"
                          />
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
                          onClick={() => setInspectSnapshot(item)}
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
                            onClick={() => handleDownload(item)}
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
        onClose={() => setInspectSnapshot(null)}
        canPrevious={inspectIndex > 0}
        canNext={inspectIndex >= 0 && inspectIndex < filtered.length - 1}
        onPrevious={() => {
          if (inspectIndex > 0) setInspectSnapshot(filtered[inspectIndex - 1]);
        }}
        onNext={() => {
          if (inspectIndex >= 0 && inspectIndex < filtered.length - 1) {
            setInspectSnapshot(filtered[inspectIndex + 1]);
          }
        }}
        positionLabel={
          inspectIndex >= 0 ? `Submission ${inspectIndex + 1} of ${filtered.length}` : null
        }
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

function TeacherSubmissionsWithRouter() {
  const [searchParams, setSearchParams] = useSearchParams();
  return <TeacherSubmissionsContent searchParams={searchParams} setSearchParams={setSearchParams} />;
}

export function TeacherSubmissionsPage() {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <TeacherSubmissionsWithRouter />;
  }
  const fallbackParams = new URLSearchParams(
    typeof window !== "undefined" ? window.location.search : ""
  );
  return <TeacherSubmissionsContent searchParams={fallbackParams} />;
}
