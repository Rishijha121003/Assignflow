import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, ChevronRight, FolderTree, Pencil, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import {
  useCreateAcademicUnit,
  useInstitutionOverview,
  useUpdateAcademicUnit,
} from "../hooks/useInstitution";
import {
  createDepartmentSchema,
  updateUnitSchema,
  type CreateDepartmentFormValues,
  type UpdateUnitFormValues,
} from "../schemas/institutionSchemas";
import type { AcademicUnitResponse } from "../types/institution";

export function AdminUnitsPage() {
  const { user } = useAuth();
  const overviewQuery = useInstitutionOverview(Boolean(user));
  const createMutation = useCreateAcademicUnit();
  const updateMutation = useUpdateAcademicUnit();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<AcademicUnitResponse | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const units = useMemo(
    () => overviewQuery.data?.academic_units ?? [],
    [overviewQuery.data?.academic_units]
  );
  const schools = useMemo(() => units.filter((u) => u.unit_type === "school"), [units]);
  const schoolIds = useMemo(() => new Set(schools.map((s) => s.id)), [schools]);

  const departmentsBySchool = useMemo(() => {
    const map = new Map<number, AcademicUnitResponse[]>();
    for (const unit of units) {
      if (unit.unit_type === "department" && unit.parent_unit_id !== null) {
        const list = map.get(unit.parent_unit_id) ?? [];
        list.push(unit);
        map.set(unit.parent_unit_id, list);
      }
    }
    return map;
  }, [units]);

  const standaloneDepartments = useMemo(
    () =>
      units.filter(
        (u) =>
          u.unit_type === "department" &&
          (u.parent_unit_id === null || !schoolIds.has(u.parent_unit_id))
      ),
    [units, schoolIds]
  );

  const canCreateDepartment = schools.length > 0;

  const createForm = useForm<CreateDepartmentFormValues>({
    resolver: zodResolver(createDepartmentSchema),
    defaultValues: { parent_unit_id: "", name: "", code: "" },
  });

  const editForm = useForm<UpdateUnitFormValues>({
    resolver: zodResolver(updateUnitSchema),
    defaultValues: { name: "", code: "" },
  });

  useEffect(() => {
    if (!createOpen) return;
    setDialogError(null);
    createForm.reset({
      parent_unit_id: schools[0]?.id ? String(schools[0].id) : "",
      name: "",
      code: "",
    });
  }, [createOpen, schools, createForm]);

  useEffect(() => {
    if (!editingUnit) return;
    setDialogError(null);
    editForm.reset({
      name: editingUnit.name,
      code: editingUnit.code ?? "",
    });
  }, [editingUnit, editForm]);

  const handleCreateDepartment = async (values: CreateDepartmentFormValues) => {
    setDialogError(null);
    try {
      await createMutation.mutateAsync({
        name: values.name.trim(),
        code: values.code?.trim() || null,
        unit_type: "department",
        parent_unit_id: Number(values.parent_unit_id),
      });
      setCreateOpen(false);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Failed to create department.");
    }
  };

  const handleUpdateUnit = async (values: UpdateUnitFormValues) => {
    if (!editingUnit) return;
    setDialogError(null);
    try {
      await updateMutation.mutateAsync({
        unitId: editingUnit.id,
        payload: {
          name: values.name.trim(),
          code: values.code?.trim() || "",
        },
      });
      setEditingUnit(null);
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : "Failed to update academic unit.");
    }
  };

  if (overviewQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <LoadingState message="Loading academic units..." />
        </CardContent>
      </Card>
    );
  }

  if (overviewQuery.isError) {
    return (
      <Card>
        <CardContent className="py-10">
          <ErrorState
            message={overviewQuery.error.message || "Unable to load academic units."}
            onRetry={() => void overviewQuery.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  const institution = overviewQuery.data?.institution ?? null;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Academic Units
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            Organize schools and departments within your scoped institutional hierarchy.
          </p>
        </div>

        {canCreateDepartment ? (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Department
          </Button>
        ) : null}
      </div>

      {!canCreateDepartment && units.length > 0 ? (
        <div className="rounded-[16px] border border-[#E4E8F2] bg-[#EAE8FE]/55 px-4 py-3 text-xs text-[#181A33]">
          <span className="font-semibold">Department Admin scope:</span> You can manage and rename
          your assigned department below. Creating child departments requires School Admin scope, and
          top-level schools are provisioned by backend setup.
        </div>
      ) : null}

      {institution ? (
        <div className="rounded-[18px] border border-[#E4E8F2] bg-gradient-to-r from-[#EAE8FE]/70 via-white to-[#E1F2FE]/60 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#5B52E5] text-white shadow-xs">
              <Building2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-[#181A33] truncate">
                {institution.name}
              </p>
              <p className="text-xs text-[#5C6278]">
                Singleton Institution{institution.code ? ` · ${institution.code}` : ""} ·{" "}
                {units.length} unit{units.length === 1 ? "" : "s"} in scope
              </p>
            </div>
          </div>
          <Badge tone="lavender">Institution</Badge>
        </div>
      ) : null}

      {units.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No academic units in your scope"
              description="Ask a backend administrator to assign your AdminUnitScope."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {schools.map((school) => {
            const children = departmentsBySchool.get(school.id) ?? [];
            return (
              <Card key={school.id}>
                <CardHeader className="mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EAE8FE] text-[#5B52E5]">
                      <FolderTree className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <CardTitle className="truncate">{school.name}</CardTitle>
                      <p className="text-xs text-[#5C6278]">
                        School{school.code ? ` · Code: ${school.code}` : ""} · {children.length}{" "}
                        department{children.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="lavender">School</Badge>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditingUnit(school)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {children.length === 0 ? (
                    <p className="text-xs text-[#5C6278]">
                      No child departments created under this school yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pl-3 sm:pl-5 border-l-2 border-[#EAE8FE]">
                      {children.map((dept) => (
                        <div
                          key={dept.id}
                          className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5 flex items-center justify-between gap-3 hover:border-[#5B52E5]/35 hover:bg-white transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ChevronRight className="h-4 w-4 text-[#5B52E5] shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#181A33] truncate">
                                {dept.name}
                              </p>
                              <p className="text-xs text-[#5C6278]">
                                Department{dept.code ? ` · ${dept.code}` : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge tone="blue">Department</Badge>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Edit ${dept.name}`}
                              onClick={() => setEditingUnit(dept)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}

          {standaloneDepartments.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Assigned Departments</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {standaloneDepartments.map((dept) => (
                  <div
                    key={dept.id}
                    className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#181A33] truncate">{dept.name}</p>
                      <p className="text-xs text-[#5C6278]">
                        Department{dept.code ? ` · Code: ${dept.code}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge tone="blue">Department</Badge>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditingUnit(dept)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => {
          if (!createMutation.isPending) setCreateOpen(false);
        }}
        dismissible={!createMutation.isPending}
        title="Create Department"
        description="Add a child department under a school within your Admin scope."
      >
        <form
          onSubmit={(e) => void createForm.handleSubmit(handleCreateDepartment)(e)}
          className="space-y-4"
          noValidate
        >
          {dialogError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {dialogError}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="dept-parent-school" className="text-xs font-semibold text-[#181A33]">
              Parent School
            </label>
            <select
              id="dept-parent-school"
              className="h-10 rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3 text-sm text-[#181A33] outline-none focus:bg-white focus:border-[#5B52E5]"
              {...createForm.register("parent_unit_id")}
            >
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
            {createForm.formState.errors.parent_unit_id ? (
              <p role="alert" className="text-xs font-medium text-red-600">
                {createForm.formState.errors.parent_unit_id.message}
              </p>
            ) : null}
          </div>

          <Input
            label="Department Name"
            placeholder="e.g. Computer Science"
            error={createForm.formState.errors.name?.message}
            {...createForm.register("name")}
          />

          <Input
            label="Department Code (Optional)"
            placeholder="e.g. CSE"
            error={createForm.formState.errors.code?.message}
            {...createForm.register("code")}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={createMutation.isPending}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create Department"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editingUnit)}
        onClose={() => {
          if (!updateMutation.isPending) setEditingUnit(null);
        }}
        dismissible={!updateMutation.isPending}
        title="Edit Academic Unit"
        description={
          editingUnit
            ? `Update name or code for ${editingUnit.name} (${editingUnit.unit_type}).`
            : undefined
        }
      >
        <form
          onSubmit={(e) => void editForm.handleSubmit(handleUpdateUnit)(e)}
          className="space-y-4"
          noValidate
        >
          {dialogError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {dialogError}
            </div>
          ) : null}

          <Input
            label="Unit Name"
            error={editForm.formState.errors.name?.message}
            {...editForm.register("name")}
          />

          <Input
            label="Unit Code (Optional)"
            placeholder="Leave blank to clear code"
            error={editForm.formState.errors.code?.message}
            {...editForm.register("code")}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={updateMutation.isPending}
              onClick={() => setEditingUnit(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
