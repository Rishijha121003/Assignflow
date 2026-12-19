import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FilePlus2,
  FolderOpen,
  Layers,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useInRouterContext, useSearchParams, type SetURLSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  useInstitutionOverview,
  useTeachingAssignments,
} from "@/features/institution/hooks/useInstitution";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  Table,
  TableBody as TBody,
  TableCell as Td,
  TableHeaderCell as Th,
  TableHead as THead,
  TableRow as Tr,
} from "@/components/ui/Table";
import {
  useAssignmentClasses,
  useAssignmentsList,
  useDeleteAssignment,
  usePublishAssignment,
} from "../hooks/useAssignments";
import { formatAssignmentApiError } from "../services/assignmentsApi";
import type { AssignmentResponse, ClassOption } from "../types/assignment";
import { AssignmentFormDialog } from "../components/AssignmentFormDialog";
import { AssignmentSubmissionsDialog } from "../components/AssignmentSubmissionsDialog";

function getStatusBadgeTone(status: string): "emerald" | "amber" | "neutral" {
  if (status === "active") return "emerald";
  if (status === "draft") return "amber";
  return "neutral";
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const num = Number(raw.trim());
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

interface SubjectFilterOption {
  value: string;
  label: string;
}

function TeacherAssignmentsContent({
  searchParams,
  setSearchParams,
}: {
  searchParams: URLSearchParams;
  setSearchParams?: SetURLSearchParams;
}) {
  const assignmentsQuery = useAssignmentsList(true);
  const classesQuery = useAssignmentClasses(true);
  const teachingAssignmentsQuery = useTeachingAssignments(true);
  const publishMutation = usePublishAssignment();
  const deleteMutation = useDeleteAssignment();

  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dueFilter, setDueFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<AssignmentResponse | null>(null);
  const [submissionsTarget, setSubmissionsTarget] = useState<AssignmentResponse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deepLinkWarning, setDeepLinkWarning] = useState<string | null>(null);

  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const teachingAssignments = useMemo(
    () => teachingAssignmentsQuery.data ?? [],
    [teachingAssignmentsQuery.data]
  );

  const shouldCheckInstitution = Boolean(
    !classesQuery.isLoading &&
      !teachingAssignmentsQuery.isLoading &&
      !classesQuery.isError &&
      !teachingAssignmentsQuery.isError &&
      classes.length === 0 &&
      teachingAssignments.length === 0
  );
  const institutionQuery = useInstitutionOverview(shouldCheckInstitution);

  const hasInstitutionalClass = useMemo(
    () =>
      classes.some(
        (c) =>
          (c.academic_unit_id !== null && c.academic_unit_id !== undefined) ||
          c.teacher_id === null
      ),
    [classes]
  );

  const isInstitutionalTeacher = Boolean(
    teachingAssignments.length > 0 ||
      hasInstitutionalClass ||
      (classes.length === 0 &&
        (Boolean(institutionQuery.data?.institution) || institutionQuery.isError))
  );

  const authorizedClasses = useMemo(() => {
    const byId = new Map<number, ClassOption>();
    for (const cls of classes) {
      byId.set(cls.id, cls);
    }
    for (const cst of teachingAssignments) {
      if (!byId.has(cst.class_id)) {
        byId.set(cst.class_id, {
          id: cst.class_id,
          name: cst.class_name ?? `Class #${cst.class_id}`,
          description: null,
          join_code: "",
          teacher_id: null,
          teacher_name: null,
          semester_id: null,
          academic_unit_id: 1,
          student_count: 0,
          assignment_count: 0,
        });
      }
    }
    return Array.from(byId.values());
  }, [classes, teachingAssignments]);

  const authorizedSubjectOptions = useMemo<SubjectFilterOption[]>(() => {
    if (teachingAssignments.length > 0 || isInstitutionalTeacher) {
      const relevant =
        classFilter === "all"
          ? teachingAssignments
          : teachingAssignments.filter((t) => String(t.class_id) === classFilter);
      const nameCounts = new Map<string, number>();
      const seenIds = new Set<number>();
      for (const item of relevant) {
        if (!seenIds.has(item.subject_id)) {
          seenIds.add(item.subject_id);
          const nameKey = (item.subject_name ?? "").toLowerCase();
          nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
        }
      }
      const options: SubjectFilterOption[] = [];
      const emitted = new Set<number>();
      for (const item of relevant) {
        if (emitted.has(item.subject_id)) continue;
        emitted.add(item.subject_id);
        const baseName = item.subject_name ?? `Subject #${item.subject_id}`;
        const hasDup = (nameCounts.get(baseName.toLowerCase()) ?? 0) > 1;
        options.push({
          value: `id:${item.subject_id}`,
          label:
            hasDup && classFilter === "all" && item.class_name
              ? `${baseName} (${item.class_name})`
              : baseName,
        });
      }
      return options;
    }

    const byKey = new Map<string, string>();
    for (const a of assignments) {
      if (classFilter !== "all" && String(a.class_id ?? "") !== classFilter) {
        continue;
      }
      if (a.subject_id !== null && a.subject_id !== undefined) {
        byKey.set(`id:${a.subject_id}`, a.subject);
      } else if (a.subject?.trim()) {
        byKey.set(`name:${a.subject.trim().toLowerCase()}`, a.subject.trim());
      }
    }
    return Array.from(byKey.entries()).map(([value, label]) => ({ value, label }));
  }, [teachingAssignments, isInstitutionalTeacher, classFilter, assignments]);

  const rawClassParam = searchParams.get("class_id");
  const rawSubjectParam = searchParams.get("subject_id");
  const filtersReady =
    !classesQuery.isLoading &&
    !teachingAssignmentsQuery.isLoading &&
    (teachingAssignments.length > 0 || isInstitutionalTeacher || !assignmentsQuery.isLoading);

  useEffect(() => {
    if (!filtersReady) return;
    if (rawClassParam === null && rawSubjectParam === null) {
      setClassFilter("all");
      setSubjectFilter("all");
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
        warnings.push("Requested class filter is invalid or not assigned to you.");
      }
    }

    let resolvedSubject = "all";
    if (rawSubjectParam !== null && rawSubjectParam.trim() !== "") {
      const parsedSubject = parsePositiveInt(rawSubjectParam);
      if (parsedSubject === null) {
        warnings.push("Requested subject filter is invalid or not assigned to you.");
      } else if (teachingAssignments.length > 0 || isInstitutionalTeacher) {
        const match = teachingAssignments.find(
          (t) =>
            t.subject_id === parsedSubject &&
            (resolvedClass === "all" || String(t.class_id) === resolvedClass)
        );
        if (match) {
          resolvedSubject = `id:${parsedSubject}`;
        } else {
          warnings.push("Requested subject filter is invalid or not assigned to you.");
        }
      } else {
        const legacyMatch = assignments.some(
          (a) =>
            a.subject_id === parsedSubject &&
            (resolvedClass === "all" || String(a.class_id ?? "") === resolvedClass)
        );
        if (legacyMatch) {
          resolvedSubject = `id:${parsedSubject}`;
        } else {
          warnings.push("Requested subject filter was not found.");
        }
      }
    }

    setClassFilter(resolvedClass);
    setSubjectFilter(resolvedSubject);
    setDeepLinkWarning(warnings.length > 0 ? warnings.join(" ") : null);
  }, [
    filtersReady,
    rawClassParam,
    rawSubjectParam,
    authorizedClasses,
    teachingAssignments,
    isInstitutionalTeacher,
    assignments,
  ]);

  const syncUrlParams = (nextClass: string, nextSubject: string) => {
    if (!setSearchParams) return;
    const next = new URLSearchParams(searchParams);
    if (nextClass !== "all") {
      next.set("class_id", nextClass);
    } else {
      next.delete("class_id");
    }
    if (nextSubject.startsWith("id:")) {
      next.set("subject_id", nextSubject.slice(3));
    } else {
      next.delete("subject_id");
    }
    setSearchParams(next, { replace: true });
  };

  const handleClassFilterChange = (nextClass: string) => {
    setDeepLinkWarning(null);
    setClassFilter(nextClass);
    let nextSubject = subjectFilter;
    if (nextSubject.startsWith("id:") && nextClass !== "all") {
      const subId = Number(nextSubject.slice(3));
      const stillValid =
        teachingAssignments.length > 0 || isInstitutionalTeacher
          ? teachingAssignments.some(
              (t) => String(t.class_id) === nextClass && t.subject_id === subId
            )
          : assignments.some(
              (a) => String(a.class_id ?? "") === nextClass && a.subject_id === subId
            );
      if (!stillValid) {
        nextSubject = "all";
        setSubjectFilter("all");
      }
    } else if (nextSubject.startsWith("name:") && nextClass !== "all") {
      nextSubject = "all";
      setSubjectFilter("all");
    }
    syncUrlParams(nextClass, nextSubject);
  };

  const handleSubjectFilterChange = (nextSubject: string) => {
    setDeepLinkWarning(null);
    setSubjectFilter(nextSubject);
    syncUrlParams(classFilter, nextSubject);
  };

  const canCreateAssignments =
    !isInstitutionalTeacher ||
    teachingAssignments.length > 0 ||
    classes.some((c) => c.academic_unit_id == null && c.teacher_id != null);

  const stats = useMemo(() => {
    const now = Date.now();
    const total = assignments.length;
    const published = assignments.filter((a) => a.status === "active").length;
    const pendingEval = assignments.filter((a) => a.submission_count > 0).length;
    const completed = assignments.filter(
      (a) => a.status === "closed" || new Date(a.due_date).getTime() < now
    ).length;
    return { total, published, pendingEval, completed };
  }, [assignments]);

  const filteredAssignments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const now = Date.now();
    return assignments.filter((a) => {
      if (query && !a.title.toLowerCase().includes(query) && !a.subject.toLowerCase().includes(query)) {
        return false;
      }
      if (classFilter !== "all" && String(a.class_id ?? "") !== classFilter) {
        return false;
      }
      if (subjectFilter !== "all") {
        if (subjectFilter.startsWith("id:")) {
          if (a.subject_id !== Number(subjectFilter.slice(3))) return false;
        } else if (subjectFilter.startsWith("name:")) {
          if (a.subject.trim().toLowerCase() !== subjectFilter.slice(5)) return false;
        }
      }
      if (statusFilter !== "all" && a.status !== statusFilter) {
        return false;
      }
      if (dueFilter === "upcoming" && new Date(a.due_date).getTime() < now) {
        return false;
      }
      if (dueFilter === "overdue" && new Date(a.due_date).getTime() >= now) {
        return false;
      }
      return true;
    });
  }, [assignments, searchTerm, classFilter, subjectFilter, statusFilter, dueFilter]);

  const handlePublish = async (assignment: AssignmentResponse) => {
    setActionError(null);
    try {
      await publishMutation.mutateAsync(assignment.id);
    } catch (err) {
      setActionError(formatAssignmentApiError(err, "Unable to publish assignment."));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(formatAssignmentApiError(err, "Unable to delete assignment."));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Assignments
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            {isInstitutionalTeacher
              ? "Create, publish, and grade coursework within your assigned class–subject pairs."
              : "Create, publish, and grade coursework across your classes."}
          </p>
        </div>
        {canCreateAssignments ? (
          <Button
            variant="primary"
            onClick={() => {
              setEditingAssignment(null);
              setFormOpen(true);
            }}
          >
            <FilePlus2 className="h-4 w-4" />
            Create Assignment
          </Button>
        ) : null}
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Assignment Overview">
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#EAE8FE] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Total Assignments</span>
            <div className="font-display text-[28px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.total}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#5B52E5]">
            <Layers className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#E0F7E6] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Published / Active</span>
            <div className="font-display text-[28px] font-bold text-[#116530] tabular-nums mt-0.5">
              {stats.published}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#116530]">
            <CheckCircle2 className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#FCE9DC] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">With Submissions</span>
            <div className="font-display text-[28px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.pendingEval}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#E9782D]">
            <ClipboardCheck className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#E1F2FE] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Past Due / Closed</span>
            <div className="font-display text-[28px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.completed}
            </div>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-white text-[#4A80E8]">
            <Clock className="h-5 w-5" />
          </span>
        </div>
      </section>

      <Card className="p-3.5 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by title or subject..."
              aria-label="Search assignments"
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
            {authorizedClasses.map((cls) => (
              <option key={cls.id} value={String(cls.id)}>
                {cls.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => handleSubjectFilterChange(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
          >
            <option value="all">All Subjects</option>
            {authorizedSubjectOptions.map((sub) => (
              <option key={sub.value} value={sub.value}>
                {sub.label}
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
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="closed">Closed</option>
          </select>

          <select
            aria-label="Filter by due date"
            value={dueFilter}
            onChange={(e) => setDueFilter(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
          >
            <option value="all">Any Due Date</option>
            <option value="upcoming">Upcoming</option>
            <option value="overdue">Past Due</option>
          </select>
        </div>
      </Card>

      {deepLinkWarning ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {deepLinkWarning}
          </span>
          <button
            type="button"
            onClick={() => setDeepLinkWarning(null)}
            className="font-semibold text-amber-900 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {actionError}
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          {assignmentsQuery.isLoading ? (
            <LoadingState message="Loading assignments..." />
          ) : assignmentsQuery.isError ? (
            <ErrorState
              message={formatAssignmentApiError(
                assignmentsQuery.error,
                "Unable to load assignments."
              )}
              onRetry={() => void assignmentsQuery.refetch()}
            />
          ) : filteredAssignments.length === 0 ? (
            <EmptyState
              title={
                isInstitutionalTeacher && !canCreateAssignments && assignments.length === 0
                  ? "No assigned subjects yet"
                  : "No matching assignments"
              }
              description={
                assignments.length === 0
                  ? isInstitutionalTeacher && !canCreateAssignments
                    ? "An institution administrator must assign a class and subject to you before you can create assignments."
                    : "Create your first assignment to get started."
                  : "Try adjusting your search or filter criteria."
              }
              action={
                assignments.length === 0 && canCreateAssignments ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingAssignment(null);
                      setFormOpen(true);
                    }}
                  >
                    Create Assignment
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <THead>
                    <tr>
                      <Th>Assignment</Th>
                      <Th>Class</Th>
                      <Th>Due Date</Th>
                      <Th>Marks</Th>
                      <Th>Submissions</Th>
                      <Th>Status</Th>
                      <Th className="text-right">Actions</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {filteredAssignments.map((item) => (
                      <Tr key={item.id}>
                        <Td>
                          <div className="font-semibold text-slate-900">{item.title}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                            <span>{item.subject}</span>
                            <span>&middot; Unit {item.unit}</span>
                            {item.download_url ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionError(null);
                                  void downloadAuthenticatedFile(
                                    item.download_url!,
                                    item.file_name || `assignment_${item.id}.pdf`
                                  ).catch((err) =>
                                    setActionError(
                                      formatAssignmentApiError(err, "Failed to download PDF.")
                                    )
                                  );
                                }}
                                className="inline-flex items-center gap-1 text-emerald-700 font-medium hover:underline cursor-pointer"
                              >
                                <Download className="h-3 w-3" /> PDF
                              </button>
                            ) : null}
                          </div>
                        </Td>
                        <Td className="text-slate-600">{item.class_name || "Standalone"}</Td>
                        <Td className="text-slate-600 whitespace-nowrap">
                          {new Date(item.due_date).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </Td>
                        <Td className="font-semibold text-slate-800">{item.max_marks}</Td>
                        <Td className="text-slate-700">
                          {item.submission_count}
                          {item.total_students > 0 ? ` / ${item.total_students}` : ""}
                        </Td>
                        <Td>
                          <Badge tone={getStatusBadgeTone(item.status)} className="capitalize">
                            {item.status}
                          </Badge>
                        </Td>
                        <Td className="text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setSubmissionsTarget(item)}
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Submissions
                            </Button>
                            {item.status === "draft" ? (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={publishMutation.isPending}
                                onClick={() => void handlePublish(item)}
                              >
                                <Send className="h-3.5 w-3.5" />
                                Publish
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Edit ${item.title}`}
                              onClick={() => {
                                setEditingAssignment(item);
                                setFormOpen(true);
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${item.title}`}
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </div>

              <div className="md:hidden space-y-3">
                {filteredAssignments.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 bg-white/80 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 break-words [overflow-wrap:anywhere]">
                          {item.class_name || "Standalone"} &middot; {item.subject} &middot; Unit {item.unit}
                        </p>
                      </div>
                      <Badge tone={getStatusBadgeTone(item.status)} className="capitalize shrink-0">
                        {item.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>Due: {new Date(item.due_date).toLocaleDateString()}</span>
                      <span>Max: {item.max_marks}</span>
                      <span>
                        Submissions: {item.submission_count}
                        {item.total_students > 0 ? ` / ${item.total_students}` : ""}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setSubmissionsTarget(item)}
                      >
                        Submissions &amp; Grade
                      </Button>
                      {item.download_url ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setActionError(null);
                            void downloadAuthenticatedFile(
                              item.download_url!,
                              item.file_name || `assignment_${item.id}.pdf`
                            ).catch((err) =>
                              setActionError(
                                formatAssignmentApiError(err, "Failed to download PDF.")
                              )
                            );
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Question PDF
                        </Button>
                      ) : null}
                      {item.status === "draft" ? (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={publishMutation.isPending}
                          onClick={() => void handlePublish(item)}
                        >
                          Publish
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingAssignment(item);
                          setFormOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(item)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <AssignmentFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        classes={authorizedClasses}
        teachingAssignments={teachingAssignments}
        isInstitutionalTeacher={isInstitutionalTeacher}
        defaultClassId={classFilter !== "all" ? classFilter : undefined}
        defaultSubjectId={subjectFilter.startsWith("id:") ? subjectFilter.slice(3) : undefined}
        editingAssignment={editingAssignment}
      />

      <AssignmentSubmissionsDialog
        assignment={submissionsTarget}
        onClose={() => setSubmissionsTarget(null)}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Assignment"
        description={`Are you sure you want to permanently delete "${deleteTarget?.title ?? ""}"? This cannot be undone.`}
      >
        <div className="flex justify-end gap-2.5 pt-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={deleteMutation.isPending}
            onClick={() => void handleDelete()}
          >
            {deleteMutation.isPending ? "Deleting..." : "Delete Assignment"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function TeacherAssignmentsWithRouter() {
  const [searchParams, setSearchParams] = useSearchParams();
  return <TeacherAssignmentsContent searchParams={searchParams} setSearchParams={setSearchParams} />;
}

export function TeacherAssignmentsPage() {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <TeacherAssignmentsWithRouter />;
  }
  const fallbackParams = new URLSearchParams(
    typeof window !== "undefined" ? window.location.search : ""
  );
  return <TeacherAssignmentsContent searchParams={fallbackParams} />;
}
