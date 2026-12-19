import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { useAuth } from "@/features/auth/useAuth";
import { AcademicUnitSelector } from "../components/AcademicUnitSelector";
import {
  useAdminUnits,
  useCreateUnitSemester,
  useUnitSemesters,
} from "../hooks/useInstitution";
import {
  unitSemesterSchema,
  type UnitSemesterFormValues,
} from "../schemas/institutionSchemas";

function getStatusTone(status: string): "mint" | "blue" | "neutral" {
  if (status === "active") return "mint";
  if (status === "completed") return "blue";
  return "neutral";
}

export function AdminSemestersPage() {
  const { user } = useAuth();
  const unitsQuery = useAdminUnits(Boolean(user));
  const units = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data]);

  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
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

  const semestersQuery = useUnitSemesters(selectedUnitId, selectedUnitId !== null);
  const createMutation = useCreateUnitSemester(selectedUnitId);

  const form = useForm<UnitSemesterFormValues>({
    resolver: zodResolver(unitSemesterSchema),
    defaultValues: {
      name: "",
      academic_year: "",
      start_date: "",
      end_date: "",
      status: "active",
      program: "B.Tech CSE",
    },
  });

  useEffect(() => {
    if (!createOpen) return;
    setServerError(null);
    const year = new Date().getFullYear();
    form.reset({
      name: "",
      academic_year: `${year} - ${year + 1}`,
      start_date: `${year}-08-01`,
      end_date: `${year}-12-15`,
      status: "active",
      program: "B.Tech CSE",
    });
  }, [createOpen, form]);

  const semesters = useMemo(() => semestersQuery.data ?? [], [semestersQuery.data]);
  const activeTerm = useMemo(
    () => semesters.find((s) => s.status === "active") ?? null,
    [semesters]
  );

  const filteredSemesters = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return semesters.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.academic_year.toLowerCase().includes(q) ||
        (s.program ?? "").toLowerCase().includes(q)
      );
    });
  }, [semesters, statusFilter, searchTerm]);

  const handleCreateSemester = async (values: UnitSemesterFormValues) => {
    setServerError(null);
    try {
      await createMutation.mutateAsync({
        name: values.name.trim(),
        academic_year: values.academic_year.trim(),
        start_date: values.start_date,
        end_date: values.end_date,
        status: values.status,
        program: values.program?.trim() || null,
      });
      setCreateOpen(false);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to create semester.");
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

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            Semester Lifecycle &amp; Calendar
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            Create and inspect academic terms scoped to each School or Department.
          </p>
        </div>

        {selectedUnitId !== null ? (
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Semester
          </Button>
        ) : null}
      </div>

      {units.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No academic units assigned"
              description="Semester management requires at least one assigned academic unit."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Stitch Active Term Spotlight Banner */}
          {activeTerm ? (
            <section className="rounded-[20px] bg-[#181A33] text-white p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1.5 min-w-0">
                <span className="inline-flex items-center rounded-full bg-[#E0F7E6]/20 text-[#E0F7E6] font-mono text-[11px] font-medium px-2.5 py-0.5">
                  ACTIVE TERM
                </span>
                <h2 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px]">
                  {activeTerm.name}
                </h2>
                <p className="text-xs sm:text-sm text-white/75 font-mono tabular-nums">
                  {activeTerm.start_date} &rarr; {activeTerm.end_date} · {activeTerm.academic_year}
                  {activeTerm.program ? ` · ${activeTerm.program}` : ""}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3 shrink-0">
                <div className="rounded-[14px] bg-white/10 px-4 py-3 text-center">
                  <p className="text-[11px] text-white/70">Assignments</p>
                  <p className="font-display text-xl font-bold tabular-nums">
                    {activeTerm.assignment_count}
                  </p>
                </div>
                <div className="rounded-[14px] bg-white/10 px-4 py-3 text-center">
                  <p className="text-[11px] text-white/70">Students</p>
                  <p className="font-display text-xl font-bold tabular-nums">
                    {activeTerm.student_count}
                  </p>
                </div>
                <div className="rounded-[14px] bg-white/10 px-4 py-3 text-center">
                  <p className="text-[11px] text-white/70">Completion</p>
                  <p className="font-display text-xl font-bold tabular-nums text-[#E0F7E6]">
                    {Math.round(activeTerm.completion_rate)}%
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          <Card>
            <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <AcademicUnitSelector
                units={units}
                selectedUnitId={selectedUnitId}
                onChange={setSelectedUnitId}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Filter semester status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 rounded-full border border-[#E4E8F2] bg-white px-3.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="archived">Archived</option>
                </select>

                <div className="relative flex-1 sm:flex-initial">
                  <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search semesters..."
                    aria-label="Search semesters"
                    className="h-10 w-full sm:w-52 rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              {semestersQuery.isLoading ? (
                <LoadingState message="Loading unit semesters..." />
              ) : semestersQuery.isError ? (
                <ErrorState
                  message={semestersQuery.error.message || "Unable to load semesters."}
                  onRetry={() => void semestersQuery.refetch()}
                />
              ) : filteredSemesters.length === 0 ? (
                <EmptyState
                  title={
                    semesters.length === 0 ? "No semesters created yet" : "No matching semesters"
                  }
                  description={
                    semesters.length === 0
                      ? "Create an institutional semester so classes can be linked to a term."
                      : "Try clearing your search or status filter."
                  }
                />
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Semester</TableHeaderCell>
                          <TableHeaderCell>Academic Year</TableHeaderCell>
                          <TableHeaderCell>Dates</TableHeaderCell>
                          <TableHeaderCell>Program</TableHeaderCell>
                          <TableHeaderCell>Counts</TableHeaderCell>
                          <TableHeaderCell>Status</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {filteredSemesters.map((s) => (
                          <TableRow key={s.id}>
                            <TableCell className="font-semibold text-[#181A33]">{s.name}</TableCell>
                            <TableCell className="text-xs font-mono text-[#5C6278] tabular-nums">
                              {s.academic_year}
                            </TableCell>
                            <TableCell className="text-xs text-[#5C6278]">
                              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                                <CalendarDays className="h-3.5 w-3.5 text-[#5B52E5]" />
                                {s.start_date} &rarr; {s.end_date}
                              </span>
                            </TableCell>
                            <TableCell className="text-xs text-[#5C6278]">
                              {s.program || "—"}
                            </TableCell>
                            <TableCell className="text-xs text-[#5C6278] tabular-nums">
                              {s.assignment_count} assignments · {s.student_count} students
                            </TableCell>
                            <TableCell>
                              <Badge tone={getStatusTone(s.status)} className="capitalize">
                                {s.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="md:hidden space-y-3">
                    {filteredSemesters.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-[16px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#181A33]">{s.name}</p>
                            <p className="text-xs text-[#5C6278]">
                              {s.academic_year}
                              {s.program ? ` · ${s.program}` : ""}
                            </p>
                          </div>
                          <Badge tone={getStatusTone(s.status)} className="capitalize">
                            {s.status}
                          </Badge>
                        </div>
                        <p className="text-xs font-mono text-[#5C6278] tabular-nums">
                          {s.start_date} &rarr; {s.end_date}
                        </p>
                        <p className="text-xs text-[#5C6278] tabular-nums">
                          {s.assignment_count} assignments · {s.student_count} students
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <p className="mt-4 text-[11px] text-[#5C6278]">
                Note: Institutional semester updates, archiving, finalization, and deletion are not
                exposed on the institutional API in the current backend build.
              </p>
            </CardContent>
          </Card>
        </>
      )}

      <Dialog
        open={createOpen}
        onClose={() => {
          if (!createMutation.isPending) setCreateOpen(false);
        }}
        dismissible={!createMutation.isPending}
        title="Create Institutional Semester"
        description="Define an academic term scoped to the selected academic unit."
      >
        <form
          onSubmit={(e) => void form.handleSubmit(handleCreateSemester)(e)}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Semester Name"
              placeholder="e.g. Fall 2026"
              error={form.formState.errors.name?.message}
              {...form.register("name")}
            />
            <Input
              label="Academic Year"
              placeholder="e.g. 2026 - 2027"
              error={form.formState.errors.academic_year?.message}
              {...form.register("academic_year")}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Start Date"
              type="date"
              error={form.formState.errors.start_date?.message}
              {...form.register("start_date")}
            />
            <Input
              label="End Date"
              type="date"
              error={form.formState.errors.end_date?.message}
              {...form.register("end_date")}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="inst-sem-status" className="text-xs font-semibold text-[#181A33]">
                Status
              </label>
              <select
                id="inst-sem-status"
                className="h-10 rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3 text-sm text-[#181A33] outline-none focus:bg-white focus:border-[#5B52E5]"
                {...form.register("status")}
              >
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <Input
              label="Program (Optional)"
              placeholder="e.g. B.Tech CSE"
              error={form.formState.errors.program?.message}
              {...form.register("program")}
            />
          </div>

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
              {createMutation.isPending ? "Creating..." : "Create Semester"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
