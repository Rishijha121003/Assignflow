import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { AuthContext } from "@/features/auth/useAuth";
import {
  useInstitutionOverview,
  useTeachingAssignments,
} from "@/features/institution/hooks/useInstitution";
import { ApiError } from "@/lib/api/client";
import { SemesterDetailsDialog } from "../components/SemesterDetailsDialog";
import { SemesterFormDialog } from "../components/SemesterFormDialog";
import {
  useArchiveSemester,
  useDeleteSemester,
  useFinalizeSemester,
  useSemesters,
} from "../hooks/useSemesters";
import {
  canTeacherManageSemester,
  isInstitutionalSemester,
  type SemesterResponse,
} from "../types/semester";

function getSemesterTone(status: string): "emerald" | "blue" | "neutral" {
  if (status === "active") return "emerald";
  if (status === "completed") return "blue";
  return "neutral";
}

function getSemestersErrorMessage(error: Error): string {
  if (error instanceof ApiError && error.status === 403) {
    return "Access restricted: You do not have permission to view these semesters.";
  }
  if (error instanceof ApiError && error.status === 404) {
    return "Semesters could not be found or are no longer available.";
  }
  return error.message;
}

export function SemestersPage() {
  const qc = useQueryClient();
  const auth = useContext(AuthContext);
  const currentUserId = auth?.user?.id;

  const semestersQuery = useSemesters(undefined, true);
  const archiveMutation = useArchiveSemester();
  const finalizeMutation = useFinalizeSemester();
  const deleteMutation = useDeleteSemester();

  const [statusTab, setStatusTab] = useState<"all" | "active" | "completed" | "archived">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingSemester, setEditingSemester] = useState<SemesterResponse | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<SemesterResponse | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<SemesterResponse | null>(null);
  const [finalizeTarget, setFinalizeTarget] = useState<SemesterResponse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SemesterResponse | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const semesters = useMemo(() => semestersQuery.data ?? [], [semestersQuery.data]);

  const hasInstitutionalSemester = useMemo(
    () => semesters.some((s) => isInstitutionalSemester(s)),
    [semesters]
  );
  const hasManageableLegacySemester = useMemo(
    () => semesters.some((s) => canTeacherManageSemester(s, currentUserId)),
    [semesters, currentUserId]
  );

  const shouldCheckInstitution = Boolean(
    !semestersQuery.isLoading && !semestersQuery.isError && semesters.length === 0
  );
  const institutionQuery = useInstitutionOverview(shouldCheckInstitution);
  const teachingAssignmentsQuery = useTeachingAssignments(
    Boolean(!semestersQuery.isLoading && !semestersQuery.isError && !hasInstitutionalSemester)
  );
  const teachingAssignments = teachingAssignmentsQuery.data ?? [];

  const isInstitutionalDeployment =
    hasInstitutionalSemester ||
    teachingAssignments.length > 0 ||
    (semesters.length === 0 &&
      (Boolean(institutionQuery.data?.institution) ||
        (institutionQuery.data?.academic_units?.length ?? 0) > 0 ||
        institutionQuery.isError));
  const isCheckingInstitutionEmpty = Boolean(
    shouldCheckInstitution && (institutionQuery.isLoading || teachingAssignmentsQuery.isLoading)
  );
  const canCreateLegacySemesters =
    !semestersQuery.isLoading &&
    !semestersQuery.isError &&
    !isInstitutionalDeployment &&
    !isCheckingInstitutionEmpty;

  const counts = useMemo(() => {
    const total = semesters.length;
    const active = semesters.filter((s) => s.status === "active").length;
    const completed = semesters.filter((s) => s.status === "completed").length;
    const archived = semesters.filter((s) => s.status === "archived").length;
    return { total, active, completed, archived };
  }, [semesters]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return semesters.filter((s) => {
      if (statusTab !== "all" && s.status !== statusTab) return false;
      if (
        query &&
        !s.name.toLowerCase().includes(query) &&
        !s.academic_year.toLowerCase().includes(query) &&
        !(s.program ?? "").toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [semesters, statusTab, searchTerm]);

  const handleMutationError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
    }
    setActionError(err instanceof Error ? err.message : fallback);
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setActionNotice(null);
    setActionError(null);
    try {
      await archiveMutation.mutateAsync(archiveTarget.id);
      setActionNotice(`Archived "${archiveTarget.name}".`);
      setArchiveTarget(null);
    } catch (err) {
      handleMutationError(err, "Failed to archive semester.");
      setArchiveTarget(null);
    }
  };

  const handleFinalize = async () => {
    if (!finalizeTarget) return;
    setActionNotice(null);
    setActionError(null);
    try {
      await finalizeMutation.mutateAsync(finalizeTarget.id);
      setActionNotice(`Finalized results for "${finalizeTarget.name}".`);
      setFinalizeTarget(null);
    } catch (err) {
      handleMutationError(err, "Failed to finalize semester.");
      setFinalizeTarget(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionNotice(null);
    setActionError(null);
    try {
      const res = await deleteMutation.mutateAsync(deleteTarget.id);
      setActionNotice(res.message);
      setDeleteTarget(null);
    } catch (err) {
      handleMutationError(err, "Failed to delete semester.");
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Semesters
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isInstitutionalDeployment && !hasManageableLegacySemester
              ? "Review your assigned academic terms, scoped class metrics, and semester performance reports."
              : "Organize academic terms, link classes, and finalize semester outcomes."}
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>
        {canCreateLegacySemesters ? (
          <Button
            variant="primary"
            onClick={() => {
              setEditingSemester(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Create Semester
          </Button>
        ) : null}
      </div>

      {isInstitutionalDeployment ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-blue-200/80 bg-blue-50/80 px-4 py-3 text-xs text-blue-900"
        >
          <Building2 className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Institutional Semesters Are Managed by Admin</p>
            <p className="mt-0.5 text-blue-800/90">
              You have read-only access to semester timelines, your assigned subject counts, and
              semester reports. Creating, editing, archiving, finalizing, or deleting institutional
              semesters is restricted to administrators.
            </p>
          </div>
        </div>
      ) : null}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Semester Summary">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              {isInstitutionalDeployment && !hasManageableLegacySemester
                ? "Assigned Semesters"
                : "Total Semesters"}
            </span>
            <Calendar className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Active</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.active}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Completed</span>
            <Award className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.completed}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Archived</span>
            <Archive className="h-4 w-4 text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.archived}</div>
        </Card>
      </section>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {(["all", "active", "completed", "archived"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              className={`inline-flex min-h-11 sm:min-h-0 items-center px-3.5 py-2 sm:py-1.5 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
                statusTab === tab
                  ? "bg-[#3478F6] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by semester name, year, or program..."
            aria-label="Search semesters"
            className="h-11 sm:h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
          />
        </div>
      </Card>

      {actionNotice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {actionNotice}
        </div>
      ) : null}

      {actionError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {actionError}
        </div>
      ) : null}

      {semestersQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading semesters..." />
          </CardContent>
        </Card>
      ) : semestersQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={getSemestersErrorMessage(semestersQuery.error)}
              onRetry={() => void semestersQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            {semesters.length === 0 && isCheckingInstitutionEmpty ? (
              <LoadingState message="Checking assigned semesters..." />
            ) : (
              <EmptyState
                title={
                  semesters.length === 0 && isInstitutionalDeployment
                    ? "No assigned semesters yet"
                    : "No semesters found"
                }
                description={
                  semesters.length === 0
                    ? isInstitutionalDeployment
                      ? "Your institution administrator creates academic semesters and assigns your classes and subjects."
                      : "Create your first semester to organize classes and reports."
                    : "No semesters match your current search or filter."
                }
                action={
                  semesters.length === 0 && canCreateLegacySemesters ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setEditingSemester(null);
                        setFormOpen(true);
                      }}
                    >
                      Create Semester
                    </Button>
                  ) : undefined
                }
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((sem) => {
            const institutional = isInstitutionalSemester(sem);
            const canManage = canTeacherManageSemester(sem, currentUserId);
            return (
              <Card key={sem.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                        {sem.name}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 break-words [overflow-wrap:anywhere]">
                        {sem.academic_year} &middot; {sem.program || "B.Tech CSE"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                      <Badge tone={getSemesterTone(sem.status)} className="capitalize">
                        {sem.status}
                      </Badge>
                      {sem.is_finalized ? <Badge tone="emerald">Finalized</Badge> : null}
                      {institutional ? <Badge tone="neutral">Institution Managed</Badge> : null}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600">
                    {sem.start_date} &rarr; {sem.end_date}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/75 p-2.5 text-xs">
                    <div className="flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>
                        {sem.subject_count} {institutional ? "assigned classes" : "classes"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span>{sem.student_count} students</span>
                    </div>
                    <div className="font-semibold text-emerald-800">
                      {Math.round(sem.completion_rate)}% done
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setDetailsTarget(sem)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View Details
                    </Button>
                    {canManage ? (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditingSemester(sem);
                            setFormOpen(true);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {!sem.is_finalized ? (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={finalizeMutation.isPending}
                            onClick={() => setFinalizeTarget(sem)}
                          >
                            <Award className="h-3.5 w-3.5" />
                            Finalize
                          </Button>
                        ) : null}
                        {sem.status !== "archived" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={archiveMutation.isPending}
                            onClick={() => setArchiveTarget(sem)}
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${sem.name}`}
                          onClick={() => setDeleteTarget(sem)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </>
                    ) : null}
                  </div>

                  <Link
                    to="/reports"
                    className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Report &rarr;
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <SemesterDetailsDialog
        semester={detailsTarget}
        onClose={() => setDetailsTarget(null)}
      />

      <SemesterFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingSemester={editingSemester}
      />

      <Dialog
        open={Boolean(finalizeTarget)}
        onClose={() => {
          if (!finalizeMutation.isPending) setFinalizeTarget(null);
        }}
        dismissible={!finalizeMutation.isPending}
        title="Finalize Semester Results"
        description={`Finalizing "${finalizeTarget?.name ?? ""}" is permanent and irreversible. All submitted assignments must already be graded and released before results can be finalized.`}
      >
        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button
            variant="secondary"
            disabled={finalizeMutation.isPending}
            onClick={() => setFinalizeTarget(null)}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={finalizeMutation.isPending}
            onClick={() => void handleFinalize()}
          >
            {finalizeMutation.isPending ? "Finalizing..." : "Confirm Finalize"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(archiveTarget)}
        onClose={() => {
          if (!archiveMutation.isPending) setArchiveTarget(null);
        }}
        dismissible={!archiveMutation.isPending}
        title="Archive Semester"
        description={`Archiving "${archiveTarget?.name ?? ""}" marks the semester as archived while safely retaining all grades, submissions, and historical records.`}
      >
        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button
            variant="secondary"
            disabled={archiveMutation.isPending}
            onClick={() => setArchiveTarget(null)}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={archiveMutation.isPending}
            onClick={() => void handleArchive()}
          >
            {archiveMutation.isPending ? "Archiving..." : "Archive Semester"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Semester"
        description={`Are you sure you want to delete "${deleteTarget?.name ?? ""}"? Semesters with existing submissions cannot be deleted and should be archived instead.`}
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
            {deleteMutation.isPending ? "Deleting..." : "Delete Semester"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

