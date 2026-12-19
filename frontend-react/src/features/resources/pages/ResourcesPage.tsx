import { Download, ExternalLink, FileText, FolderOpen, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import { useClassesList, useClassSubjects } from "@/features/classes/hooks/useClasses";
import { AddResourceDialog } from "../components/AddResourceDialog";
import { useClassResources, useDeleteClassResource } from "../hooks/useResources";
import { downloadClassResource } from "../services/resourcesApi";
import { RESOURCE_CATEGORIES, type ClassResourceResponse } from "../types/resource";

export function ResourcesPage() {
  const { user } = useAuth();
  const isAcademicRole = user?.role === "teacher" || user?.role === "student";
  const isTeacher = user?.role === "teacher";

  const classesQuery = useClassesList(Boolean(user && isAcademicRole));
  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);

  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ClassResourceResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    if (selectedClassId === null && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const subjectsQuery = useClassSubjects(selectedClassId, selectedClassId !== null);
  const subjects = subjectsQuery.data ?? [];

  const resourcesQuery = useClassResources(
    selectedClassId,
    subjectFilter !== "all" ? Number(subjectFilter) : undefined,
    categoryFilter !== "all" ? categoryFilter : undefined,
    selectedClassId !== null
  );

  const deleteMutation = useDeleteClassResource(selectedClassId);
  const resources = useMemo(() => resourcesQuery.data ?? [], [resourcesQuery.data]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return resources;
    return resources.filter(
      (r) =>
        r.title.toLowerCase().includes(query) ||
        (r.description ?? "").toLowerCase().includes(query) ||
        (r.file_name ?? "").toLowerCase().includes(query)
    );
  }, [resources, searchTerm]);

  const handleDownload = async (res: ClassResourceResponse) => {
    setActionError(null);
    setDownloadingId(res.id);
    try {
      await downloadClassResource(res.id, res.file_name || `resource_${res.id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to download resource.");
    } finally {
      setDownloadingId(null);
    }
  };

  if (!isAcademicRole) {
    return <AccessRestrictedView role={user?.role} />;
  }

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete resource.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Resources Hub
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isTeacher
              ? "Share syllabi, lab manuals, lecture notes, and reference links with your classes."
              : "Access course materials, lecture notes, and reference links for your enrolled classes."}
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>

        {isTeacher ? (
          <Button
            variant="primary"
            disabled={selectedClassId === null}
            onClick={() => setAddOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Add Resource
          </Button>
        ) : null}
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            aria-label="Select Class"
            value={selectedClassId ?? ""}
            onChange={(e) => {
              setSelectedClassId(e.target.value ? Number(e.target.value) : null);
              setSubjectFilter("all");
            }}
            className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            {classes.length === 0 ? (
              <option value="">No classes</option>
            ) : (
              classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))
            )}
          </select>

          <select
            aria-label="Filter by Subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={String(sub.id)}>
                {sub.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Categories</option>
            {RESOURCE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search resources..."
              aria-label="Search resources"
              className="h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            />
          </div>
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
      ) : classes.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No classes available"
              description={
                isTeacher
                  ? "Create a class before uploading course resources."
                  : "Join a class to access shared course materials."
              }
            />
          </CardContent>
        </Card>
      ) : resourcesQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading resources..." />
          </CardContent>
        </Card>
      ) : resourcesQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={resourcesQuery.error.message}
              onRetry={() => void resourcesQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No resources found"
              description={
                resources.length === 0
                  ? "No course materials have been uploaded to this class yet."
                  : "Try adjusting your search or filter selection."
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((res) => (
            <Card key={res.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">{res.title}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {res.uploader_name || "Instructor"} &middot;{" "}
                      {new Date(res.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge tone="blue" className="shrink-0">
                    {res.category}
                  </Badge>
                </div>

                {res.description ? (
                  <p className="text-xs text-slate-600 line-clamp-2">{res.description}</p>
                ) : null}

                {res.file_name ? (
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <FileText className="h-3.5 w-3.5 text-emerald-700" />
                    <span className="truncate">{res.file_name}</span>
                    {res.file_size ? (
                      <span className="text-slate-400">
                        ({Math.max(1, Math.round(res.file_size / 1024))} KB)
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70">
                <div className="flex items-center gap-2">
                  {res.download_url ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={downloadingId === res.id}
                      onClick={() => void handleDownload(res)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingId === res.id ? "Downloading..." : "Download"}
                    </Button>
                  ) : null}
                  {res.external_url ? (
                    <a href={res.external_url} target="_blank" rel="noreferrer">
                      <Button variant="secondary" size="sm">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Link
                      </Button>
                    </a>
                  ) : null}
                  {!res.download_url && !res.external_url ? (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <FolderOpen className="h-3.5 w-3.5" /> Metadata only
                    </span>
                  ) : null}
                </div>

                {isTeacher ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${res.title}`}
                    onClick={() => setDeleteTarget(res)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      <AddResourceDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        classId={selectedClassId}
        subjects={subjects}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Resource"
        description={`Are you sure you want to delete "${deleteTarget?.title ?? ""}"?`}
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
            {deleteMutation.isPending ? "Deleting..." : "Delete Resource"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

