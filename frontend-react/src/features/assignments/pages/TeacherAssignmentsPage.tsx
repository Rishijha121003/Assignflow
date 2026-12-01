import {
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
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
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
import type { AssignmentResponse } from "../types/assignment";
import { AssignmentFormDialog } from "../components/AssignmentFormDialog";
import { AssignmentSubmissionsDialog } from "../components/AssignmentSubmissionsDialog";

function getStatusBadgeTone(status: string): "emerald" | "amber" | "neutral" {
  if (status === "active") return "emerald";
  if (status === "draft") return "amber";
  return "neutral";
}

export function TeacherAssignmentsPage() {
  const assignmentsQuery = useAssignmentsList(true);
  const classesQuery = useAssignmentClasses(true);
  const publishMutation = usePublishAssignment();
  const deleteMutation = useDeleteAssignment();

  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dueFilter, setDueFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<AssignmentResponse | null>(null);
  const [submissionsTarget, setSubmissionsTarget] = useState<AssignmentResponse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const classes = classesQuery.data ?? [];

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
  }, [assignments, searchTerm, classFilter, statusFilter, dueFilter]);

  const handlePublish = async (assignment: AssignmentResponse) => {
    setActionError(null);
    try {
      await publishMutation.mutateAsync(assignment.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to publish assignment.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to delete assignment.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Assignments
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Create, publish, and grade coursework across your classes.
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>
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
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Assignment Overview">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Assignments</span>
            <Layers className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Published / Active</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.published}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">With Submissions</span>
            <ClipboardCheck className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.pendingEval}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Past Due / Closed</span>
            <Clock className="h-4 w-4 text-slate-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.completed}</div>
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
              placeholder="Search by title or subject..."
              aria-label="Search assignments"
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
            {classes.map((cls) => (
              <option key={cls.id} value={String(cls.id)}>
                {cls.name}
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
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="closed">Closed</option>
          </select>

          <select
            aria-label="Filter by due date"
            value={dueFilter}
            onChange={(e) => setDueFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">Any Due Date</option>
            <option value="upcoming">Upcoming</option>
            <option value="overdue">Past Due</option>
          </select>
        </div>
      </Card>

      {actionError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {actionError}
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          {assignmentsQuery.isLoading ? (
            <LoadingState message="Loading assignments..." />
          ) : assignmentsQuery.isError ? (
            <ErrorState
              message={assignmentsQuery.error.message}
              onRetry={() => void assignmentsQuery.refetch()}
            />
          ) : filteredAssignments.length === 0 ? (
            <EmptyState
              title="No matching assignments"
              description={
                assignments.length === 0
                  ? "Create your first assignment to get started."
                  : "Try adjusting your search or filter criteria."
              }
              action={
                assignments.length === 0 ? (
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
                                      err instanceof Error ? err.message : "Failed to download PDF."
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
                                err instanceof Error ? err.message : "Failed to download PDF."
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
        classes={classes}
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
