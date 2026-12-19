import { zodResolver } from "@hookform/resolvers/zod";
import {
  BookOpen,
  Check,
  Copy,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { AcademicUnitSelector } from "../components/AcademicUnitSelector";
import { AdminClassManageDialog } from "../components/AdminClassManageDialog";
import {
  useAdminUnits,
  useCreateUnitClass,
  useUnitClasses,
  useUnitSemesters,
  useUpdateUnitClass,
} from "../hooks/useInstitution";
import { unitClassSchema, type UnitClassFormValues } from "../schemas/institutionSchemas";
import type {
  InstitutionalClassResponse,
  UnitClassUpdatePayload,
} from "../types/institution";

const CARD_PASTELS = [
  "bg-[#EAE8FE]/40",
  "bg-[#E1F2FE]/45",
  "bg-[#E0F7E6]/45",
  "bg-[#FCE9DC]/45",
];

export function AdminClassesPage() {
  const { user } = useAuth();
  const unitsQuery = useAdminUnits(Boolean(user));
  const units = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data]);

  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [semesterFilter, setSemesterFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<InstitutionalClassResponse | null>(null);
  const [managingClassId, setManagingClassId] = useState<number | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (units.length === 0) {
      setSelectedUnitId(null);
      return;
    }
    if (selectedUnitId === null || !units.some((u) => u.id === selectedUnitId)) {
      setSelectedUnitId(units[0].id);
    }
  }, [units, selectedUnitId]);

  useEffect(() => {
    setSemesterFilter("all");
  }, [selectedUnitId]);

  const classesQuery = useUnitClasses(selectedUnitId, selectedUnitId !== null);
  const semestersQuery = useUnitSemesters(selectedUnitId, selectedUnitId !== null);
  const createMutation = useCreateUnitClass(selectedUnitId);
  const updateMutation = useUpdateUnitClass(selectedUnitId);

  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const semesters = useMemo(() => semestersQuery.data ?? [], [semestersQuery.data]);
  const managingClass = useMemo(
    () => classes.find((c) => c.id === managingClassId) ?? null,
    [classes, managingClassId]
  );

  const initializedDialogRef = useRef<string | null>(null);

  const form = useForm<UnitClassFormValues>({
    resolver: zodResolver(unitClassSchema),
    defaultValues: { name: "", description: "", semester_id: "" },
  });

  useEffect(() => {
    if (!formOpen) {
      initializedDialogRef.current = null;
      return;
    }
    const dialogKey = editingClass ? `edit-${editingClass.id}` : "create";
    if (initializedDialogRef.current === dialogKey) {
      return;
    }
    initializedDialogRef.current = dialogKey;
    setServerError(null);
    if (editingClass) {
      form.reset({
        name: editingClass.name,
        description: editingClass.description ?? "",
        semester_id: editingClass.semester_id ? String(editingClass.semester_id) : "",
      });
    } else {
      form.reset({
        name: "",
        description: "",
        semester_id: semesters[0]?.id ? String(semesters[0].id) : "",
      });
    }
  }, [formOpen, editingClass, semesters, form]);

  const filteredClasses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return classes.filter((c) => {
      if (semesterFilter !== "all" && String(c.semester_id ?? "none") !== semesterFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q) ||
        c.join_code.toLowerCase().includes(q)
      );
    });
  }, [classes, semesterFilter, searchTerm]);

  const handleSaveClass = async (values: UnitClassFormValues) => {
    setServerError(null);
    const parsedSemesterId = values.semester_id ? Number(values.semester_id) : null;
    try {
      if (editingClass) {
        const payload: UnitClassUpdatePayload = {
          name: values.name.trim(),
          description: values.description?.trim() ?? "",
        };
        // Backend ignores semester_id: null; only send semester_id when a valid semester is chosen.
        if (parsedSemesterId !== null) {
          payload.semester_id = parsedSemesterId;
        }
        await updateMutation.mutateAsync({
          classId: editingClass.id,
          payload,
        });
      } else {
        await createMutation.mutateAsync({
          name: values.name.trim(),
          description: values.description?.trim() || null,
          semester_id: parsedSemesterId,
        });
      }
      setFormOpen(false);
      setEditingClass(null);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save class.");
    }
  };

  const handleRotateJoinCode = async () => {
    if (!editingClass) return;
    setServerError(null);
    try {
      const updated = await updateMutation.mutateAsync({
        classId: editingClass.id,
        payload: { regenerate_join_code: true },
      });
      setEditingClass(updated);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to rotate join code.");
    }
  };

  const handleCopyCode = async (cls: InstitutionalClassResponse) => {
    try {
      await navigator.clipboard.writeText(cls.join_code);
      setCopiedId(cls.id);
      setTimeout(() => setCopiedId((prev) => (prev === cls.id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures in restricted test/browser contexts
    }
  };

  if (unitsQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <LoadingState message="Loading academic unit scope..." />
        </CardContent>
      </Card>
    );
  }

  if (unitsQuery.isError) {
    return (
      <Card>
        <CardContent className="py-10">
          <ErrorState
            message={unitsQuery.error.message || "Unable to load academic units."}
            onRetry={() => void unitsQuery.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Institutional Classes
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            Create classes, manage subjects, assign one teacher per subject, and enroll students.
          </p>
        </div>

        {selectedUnitId !== null ? (
          <Button
            type="button"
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

      {units.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No academic units assigned"
              description="Class management requires at least one assigned academic unit."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <AcademicUnitSelector
                units={units}
                selectedUnitId={selectedUnitId}
                onChange={setSelectedUnitId}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter by semester"
                  value={semesterFilter}
                  onChange={(e) => setSemesterFilter(e.target.value)}
                  className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
                >
                  <option value="all">All semesters</option>
                  <option value="none">Unlinked</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <div className="relative flex-1 sm:flex-initial">
                  <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search classes..."
                    aria-label="Search classes"
                    className="h-10 w-full sm:w-52 rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {classesQuery.isLoading ? (
            <Card>
              <CardContent className="py-12">
                <LoadingState message="Loading unit classes..." />
              </CardContent>
            </Card>
          ) : classesQuery.isError ? (
            <Card>
              <CardContent className="py-10">
                <ErrorState
                  message={classesQuery.error.message || "Unable to load classes."}
                  onRetry={() => void classesQuery.refetch()}
                />
              </CardContent>
            </Card>
          ) : filteredClasses.length === 0 ? (
            <Card>
              <CardContent className="py-10">
                <EmptyState
                  title={classes.length === 0 ? "No classes created yet" : "No matching classes"}
                  description={
                    classes.length === 0
                      ? "Create a class in this unit to add subjects, assign teachers, and enroll students."
                      : "Try clearing your search or semester filter."
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredClasses.map((cls, idx) => (
                <div
                  key={cls.id}
                  className={`rounded-[18px] border border-[#E4E8F2] p-5 flex flex-col justify-between gap-4 hover:-translate-y-0.5 hover:shadow-sm transition-all ${CARD_PASTELS[idx % CARD_PASTELS.length]}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] font-medium text-[#5B52E5] bg-white border border-[#E4E8F2] px-2 py-0.5 rounded-full">
                          {cls.join_code}
                        </span>
                        <h2 className="mt-2 font-display text-[17px] font-semibold text-[#181A33] break-words">
                          {cls.name}
                        </h2>
                        {cls.description ? (
                          <p className="text-xs text-[#5C6278] mt-1 line-clamp-2">
                            {cls.description}
                          </p>
                        ) : null}
                      </div>
                      {cls.semester_name ? (
                        <Badge tone="mint" className="shrink-0">
                          {cls.semester_name}
                        </Badge>
                      ) : (
                        <Badge tone="neutral" className="shrink-0">
                          No term
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between rounded-[12px] border border-[#E4E8F2] bg-white px-3 py-2 text-xs">
                      <span className="text-[#5C6278]">
                        Join Code:{" "}
                        <code className="font-mono font-semibold text-[#181A33]">
                          {cls.join_code}
                        </code>
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(cls)}
                        aria-label={`Copy join code for ${cls.name}`}
                        className="inline-flex items-center gap-1 font-semibold text-[#5B52E5] hover:underline cursor-pointer"
                      >
                        {copiedId === cls.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-[#181A33] font-medium tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-[#5B52E5]" />
                        {cls.student_count} student{cls.student_count === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5 text-[#116530]" />
                        {cls.assignment_count} assignment{cls.assignment_count === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E4E8F2]/80">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setManagingClassId(cls.id)}
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Subjects, Teachers &amp; Students
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={`Edit ${cls.name}`}
                      onClick={() => {
                        setEditingClass(cls);
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Dialog
        open={formOpen}
        onClose={() => {
          if (!isSaving) {
            setFormOpen(false);
            setEditingClass(null);
          }
        }}
        dismissible={!isSaving}
        title={editingClass ? "Edit Class" : "Create Class"}
        description={
          editingClass
            ? "Update class details, linked unit semester, or rotate join code."
            : "Create an institutional class within the selected academic unit."
        }
      >
        <form
          onSubmit={(e) => void form.handleSubmit(handleSaveClass)(e)}
          className="space-y-4"
          noValidate
        >
          {serverError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {serverError}
            </div>
          ) : null}

          <Input
            label="Class Name"
            placeholder="e.g. CSE 3A"
            error={form.formState.errors.name?.message}
            {...form.register("name")}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="inst-class-desc" className="text-xs font-semibold text-[#181A33]">
              Description (Optional)
            </label>
            <textarea
              id="inst-class-desc"
              rows={2}
              placeholder="Section or program details..."
              className="w-full rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3.5 py-2 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
              {...form.register("description")}
            />
            {form.formState.errors.description ? (
              <p role="alert" className="text-xs font-medium text-red-600">
                {form.formState.errors.description.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="inst-class-sem" className="text-xs font-semibold text-[#181A33]">
              Unit Semester {editingClass?.semester_id ? "" : "(Optional)"}
            </label>
            <select
              id="inst-class-sem"
              className="h-10 rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3 text-sm text-[#181A33] outline-none focus:bg-white focus:border-[#5B52E5]"
              {...form.register("semester_id")}
            >
              {!editingClass?.semester_id ? <option value="">No semester linked</option> : null}
              {editingClass?.semester_id &&
              !semesters.some((s) => s.id === editingClass.semester_id) ? (
                <option value={String(editingClass.semester_id)}>
                  {editingClass.semester_name || `Semester #${editingClass.semester_id}`}
                </option>
              ) : null}
              {semesters.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name} ({s.academic_year})
                </option>
              ))}
            </select>
            {editingClass?.semester_id ? (
              <p className="text-[11px] text-[#5C6278]">
                Once linked to a semester, a class can be moved to another semester in this unit,
                but unlinking is not supported.
              </p>
            ) : null}
            {semestersQuery.isError ? (
              <p className="text-xs text-red-600">
                Unable to load unit semesters: {semestersQuery.error.message}
              </p>
            ) : null}
          </div>

          {editingClass ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB] px-3.5 py-2.5 text-xs">
              <span>
                Current Join Code:{" "}
                <code className="font-mono font-bold text-[#181A33]">{editingClass.join_code}</code>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSaving}
                onClick={() => void handleRotateJoinCode()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rotate Join Code
              </Button>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isSaving}
              onClick={() => {
                setFormOpen(false);
                setEditingClass(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving..." : editingClass ? "Save Changes" : "Create Class"}
            </Button>
          </div>
        </form>
      </Dialog>

      <AdminClassManageDialog
        cls={managingClass}
        unitId={selectedUnitId}
        onClose={() => setManagingClassId(null)}
      />
    </div>
  );
}
