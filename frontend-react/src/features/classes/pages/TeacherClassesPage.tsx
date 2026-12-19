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
import { useContext, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { AuthContext } from "@/features/auth/useAuth";
import { useInstitutionOverview } from "@/features/institution/hooks/useInstitution";
import { ApiError } from "@/lib/api/client";
import { useClassesList, useDeleteClass, useSemestersList } from "../hooks/useClasses";
import {
  canTeacherManageClass,
  isInstitutionalClass,
  type ClassResponse,
} from "../types/class";
import { ClassDetailsDialog } from "../components/ClassDetailsDialog";
import { ClassFormDialog } from "../components/ClassFormDialog";

export function TeacherClassesPage() {
  const auth = useContext(AuthContext);
  const currentUserId = auth?.user?.id;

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

  const shouldCheckInstitution = Boolean(
    !classesQuery.isLoading && !classesQuery.isError && classes.length === 0
  );
  const institutionQuery = useInstitutionOverview(shouldCheckInstitution);

  const hasInstitutionalClass = useMemo(
    () => classes.some((c) => isInstitutionalClass(c)),
    [classes]
  );
  const hasManageableLegacyClass = useMemo(
    () => classes.some((c) => canTeacherManageClass(c, currentUserId)),
    [classes, currentUserId]
  );
  const isInstitutionalDeployment =
    hasInstitutionalClass ||
    (classes.length === 0 &&
      (Boolean(institutionQuery.data?.institution) || institutionQuery.isError));
  const isCheckingInstitutionEmpty = Boolean(
    shouldCheckInstitution && institutionQuery.isLoading
  );
  const canCreateLegacyClasses =
    !classesQuery.isLoading &&
    !classesQuery.isError &&
    !isInstitutionalDeployment &&
    !isCheckingInstitutionEmpty;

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            My Classes
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            {isInstitutionalDeployment
              ? "View your assigned classes, student rosters, assigned subjects, and academic policies."
              : "Create classes, share invite codes, and manage student enrollments and subjects."}
          </p>
        </div>
        {canCreateLegacyClasses ? (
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
        ) : null}
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Classes Summary">
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#EAE8FE] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">
              {isInstitutionalDeployment ? "Assigned Classes" : "Owned Classes"}
            </span>
            <div className="font-display text-[28px] leading-tight font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.totalClasses}
            </div>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-white text-[#5B52E5]">
            <BookOpen className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#E0F7E6] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Total Enrollments</span>
            <div className="font-display text-[28px] leading-tight font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.totalStudents}
            </div>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-white text-[#116530]">
            <Users className="h-5 w-5" />
          </span>
        </div>
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#FCE9DC] p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-medium text-[#5C6278]">Class Assignments</span>
            <div className="font-display text-[28px] leading-tight font-bold text-[#181A33] tabular-nums mt-0.5">
              {stats.totalAssignments}
            </div>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-white text-[#E9782D]">
            <FileText className="h-5 w-5" />
          </span>
        </div>
      </section>

      <Card className="p-3.5 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search classes..."
              aria-label="Search classes"
              className="h-10 w-full rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
            />
          </div>

          <select
            aria-label="Filter by semester"
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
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
              message={
                classesQuery.error instanceof ApiError && classesQuery.error.status === 403
                  ? "Access restricted: You do not have permission to view these classes."
                  : classesQuery.error.message
              }
              onRetry={() => void classesQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            {classes.length === 0 && isCheckingInstitutionEmpty ? (
              <LoadingState message="Checking assigned classes..." />
            ) : (
              <EmptyState
                title={
                  classes.length === 0 && isInstitutionalDeployment
                    ? "No assigned classes yet"
                    : "No classes found"
                }
                description={
                  classes.length === 0
                    ? isInstitutionalDeployment
                      ? "Your institution administrator assigns classes and subjects to your teaching schedule."
                      : "Create your first class to start enrolling students."
                    : "Try adjusting your search or semester filter."
                }
                action={
                  classes.length === 0 && canCreateLegacyClasses ? (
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
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((cls) => {
            const canManage = canTeacherManageClass(cls, currentUserId);
            const institutional = isInstitutionalClass(cls);
            return (
              <div
                key={cls.id}
                className="rounded-[18px] border border-[#E4E8F2] bg-white p-5 flex flex-col justify-between gap-4 hover:-translate-y-0.5 hover:shadow-sm transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-[17px] font-semibold text-[#181A33] break-words [overflow-wrap:anywhere]">
                        {cls.name}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {cls.semester_name ? <Badge tone="lavender">{cls.semester_name}</Badge> : null}
                        {institutional ? <Badge tone="blue">Institution Managed</Badge> : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(cls)}
                      title="Copy invite code"
                      className="inline-flex min-h-9 sm:min-h-0 items-center gap-1 rounded-full border border-[#E4E8F2] bg-[#E0F7E6] px-2.5 py-1 font-mono text-xs font-semibold text-[#116530] hover:opacity-90 shrink-0 cursor-pointer"
                    >
                      {cls.join_code}
                      {copiedId === cls.id ? (
                        <Check className="h-3 w-3 text-[#116530]" />
                      ) : (
                        <Copy className="h-3 w-3 text-[#116530]" />
                      )}
                    </button>
                  </div>

                  <p className="text-xs text-[#5C6278] line-clamp-2">
                    {cls.description || "No class description provided."}
                  </p>

                  <div className="flex items-center gap-4 text-xs text-[#181A33] font-medium pt-1 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-[#5B52E5]" />
                      {cls.student_count} students
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-[#E9782D]" />
                      {cls.assignment_count} assignments
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E4E8F2]">
                  <Button variant="soft" size="sm" onClick={() => setInspectTarget(cls)}>
                    <Eye className="h-3.5 w-3.5" />
                    Students &amp; Details
                  </Button>
                  {canManage ? (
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
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canCreateLegacyClasses || hasManageableLegacyClass ? (
        <ClassFormDialog
          open={formOpen}
          onClose={() => setFormOpen(false)}
          editingClass={editingClass}
        />
      ) : null}

      <ClassDetailsDialog
        cls={inspectTarget}
        isTeacher
        onClose={() => setInspectTarget(null)}
      />

      {hasManageableLegacyClass ? (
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
      ) : null}
    </div>
  );
}
