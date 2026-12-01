import {
  BookOpen,
  Check,
  Copy,
  Edit3,
  Eye,
  FileText,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useClassesList, useDeleteClass, useSemestersList } from "../hooks/useClasses";
import type { ClassResponse } from "../types/class";
import { ClassDetailsDialog } from "../components/ClassDetailsDialog";
import { ClassFormDialog } from "../components/ClassFormDialog";

export function TeacherClassesPage() {
  const classesQuery = useClassesList(true);
  const semestersQuery = useSemestersList(true);
  const deleteMutation = useDeleteClass();

  const [searchTerm, setSearchTerm] = useState("");
  const [semesterFilter, setSemesterFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassResponse | null>(null);
  const [inspectTarget, setInspectTarget] = useState<ClassResponse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClassResponse | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const semesters = semestersQuery.data ?? [];

  const stats = useMemo(() => {
    const totalClasses = classes.length;
    const totalStudents = classes.reduce((acc, c) => acc + c.student_count, 0);
    const totalAssignments = classes.reduce((acc, c) => acc + c.assignment_count, 0);
    return { totalClasses, totalStudents, totalAssignments };
  }, [classes]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return classes.filter((c) => {
      if (
        query &&
        !c.name.toLowerCase().includes(query) &&
        !(c.description ?? "").toLowerCase().includes(query)
      ) {
        return false;
      }
      if (semesterFilter !== "all" && String(c.semester_id ?? "") !== semesterFilter) {
        return false;
      }
      return true;
    });
  }, [classes, searchTerm, semesterFilter]);

  const handleCopy = async (cls: ClassResponse) => {
    try {
      await navigator.clipboard.writeText(cls.join_code);
      setCopiedId(cls.id);
      setTimeout(() => setCopiedId((prev) => (prev === cls.id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete class.");
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Classes
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Create classes, share invite codes, and manage student enrollments and subjects.
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>
        <Button
          variant="primary"
          onClick={() => {
            setEditingClass(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Create Class
        </Button>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Classes Summary">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Owned Classes</span>
            <BookOpen className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.totalClasses}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Enrollments</span>
            <Users className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.totalStudents}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Class Assignments</span>
            <FileText className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{stats.totalAssignments}</div>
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
              placeholder="Search classes..."
              aria-label="Search classes"
              className="h-11 sm:h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            />
          </div>

          <select
            aria-label="Filter by semester"
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Semesters</option>
            {semesters.map((sem) => (
              <option key={sem.id} value={String(sem.id)}>
                {sem.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {actionError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {actionError}
        </div>
      ) : null}

      {classesQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading classes..." />
          </CardContent>
        </Card>
      ) : classesQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={classesQuery.error.message}
              onRetry={() => void classesQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No classes found"
              description={
                classes.length === 0
                  ? "Create your first class to start enrolling students."
                  : "Try adjusting your search or semester filter."
              }
              action={
                classes.length === 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingClass(null);
                      setFormOpen(true);
                    }}
                  >
                    Create Class
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((cls) => (
            <Card key={cls.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                      {cls.name}
                    </h2>
                    {cls.semester_name ? (
                      <Badge tone="blue" className="mt-1">
                        {cls.semester_name}
                      </Badge>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(cls)}
                    title="Copy invite code"
                    className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-2 sm:py-1 text-xs font-extrabold tracking-wider text-emerald-900 hover:bg-emerald-100 shrink-0 cursor-pointer"
                  >
                    {cls.join_code}
                    {copiedId === cls.id ? (
                      <Check className="h-3 w-3 text-emerald-700" />
                    ) : (
                      <Copy className="h-3 w-3 text-emerald-700" />
                    )}
                  </button>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">
                  {cls.description || "No class description provided."}
                </p>

                <div className="flex items-center gap-4 text-xs text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    {cls.student_count} students
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    {cls.assignment_count} assignments
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70">
                <Button variant="secondary" size="sm" onClick={() => setInspectTarget(cls)}>
                  <Eye className="h-3.5 w-3.5" />
                  Students &amp; Details
                </Button>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Edit ${cls.name}`}
                    onClick={() => {
                      setEditingClass(cls);
                      setFormOpen(true);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${cls.name}`}
                    onClick={() => setDeleteTarget(cls)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ClassFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingClass={editingClass}
      />

      <ClassDetailsDialog
        cls={inspectTarget}
        isTeacher
        onClose={() => setInspectTarget(null)}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Class"
        description={`Are you sure you want to delete "${deleteTarget?.name ?? ""}"? Enrolled students and class associations will be removed.`}
      >
        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={deleteMutation.isPending}
            onClick={() => void handleDelete()}
          >
            {deleteMutation.isPending ? "Deleting..." : "Delete Class"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
