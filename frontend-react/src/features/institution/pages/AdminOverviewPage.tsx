import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarPlus,
  FolderTree,
  Network,
  School,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import adminHeroImg from "@/assets/admin-hero.jpg";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { AcademicUnitSelector } from "../components/AcademicUnitSelector";
import {
  useInstitutionOverview,
  useUnitClasses,
  useUnitSemesters,
  useUnitTeachers,
} from "../hooks/useInstitution";

export function AdminOverviewPage() {
  const { user } = useAuth();
  const overviewQuery = useInstitutionOverview(Boolean(user));
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);

  const units = useMemo(
    () => overviewQuery.data?.academic_units ?? [],
    [overviewQuery.data?.academic_units]
  );

  useEffect(() => {
    if (units.length === 0) {
      setSelectedUnitId(null);
      return;
    }
    if (selectedUnitId === null || !units.some((u) => u.id === selectedUnitId)) {
      setSelectedUnitId(units[0].id);
    }
  }, [units, selectedUnitId]);

  const selectedUnit = units.find((u) => u.id === selectedUnitId) ?? null;

  const teachersQuery = useUnitTeachers(selectedUnitId, false, selectedUnitId !== null);
  const semestersQuery = useUnitSemesters(selectedUnitId, selectedUnitId !== null);
  const classesQuery = useUnitClasses(selectedUnitId, selectedUnitId !== null);

  if (overviewQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-12">
          <LoadingState message="Loading institutional overview..." />
        </CardContent>
      </Card>
    );
  }

  if (overviewQuery.isError) {
    return (
      <Card>
        <CardContent className="py-10">
          <ErrorState
            message={overviewQuery.error.message || "Unable to load institutional overview."}
            onRetry={() => void overviewQuery.refetch()}
          />
        </CardContent>
      </Card>
    );
  }

  const institution = overviewQuery.data?.institution ?? null;
  const schoolCount = units.filter((u) => u.unit_type === "school").length;
  const departmentCount = units.filter((u) => u.unit_type === "department").length;
  const isSchoolAdmin = schoolCount > 0;

  const teachers = teachersQuery.data ?? [];
  const semesters = semestersQuery.data ?? [];
  const classes = classesQuery.data ?? [];
  const activeSemester = semesters.find((s) => s.status === "active") ?? null;
  const totalStudentsInUnit = classes.reduce((sum, c) => sum + c.student_count, 0);
  const activeTeachersCount = teachers.filter((t) => t.is_active).length;

  const kpiError =
    teachersQuery.error?.message ||
    semestersQuery.error?.message ||
    classesQuery.error?.message ||
    null;

  const handleRetryKpis = () => {
    if (teachersQuery.isError) void teachersQuery.refetch();
    if (semestersQuery.isError) void semestersQuery.refetch();
    if (classesQuery.isError) void classesQuery.refetch();
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Institutional Overview Hero */}
      <section
        aria-label="Institutional Overview"
        className="relative overflow-hidden rounded-[24px] border border-[#DBD6FA] bg-gradient-to-r from-[#DCD6FE] via-[#E3E5FA] via-[56%] to-[#E1F3FE] px-5 py-6 sm:px-8 sm:py-7 min-h-[188px] lg:min-h-[228px] flex items-center shadow-[0_8px_28px_-10px_rgba(91,82,229,0.16)]"
      >
        {/* Seamless right-aligned admin workspace illustration */}
        <img
          src={adminHeroImg}
          alt=""
          aria-hidden="true"
          style={{
            WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 26%, black 100%)",
            maskImage: "linear-gradient(to right, transparent 0%, black 26%, black 100%)",
          }}
          className="hidden lg:block pointer-events-none select-none absolute -top-[10%] right-0 h-[120%] w-auto max-w-none"
        />

        <div className="relative z-10 flex flex-col items-start gap-3.5 w-full max-w-[640px] min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-[26px] sm:text-[32px] leading-tight font-bold tracking-[-0.5px] text-[#181A33]">
                Admin Overview
              </h1>
              {institution?.code ? (
                <span className="font-mono text-[12px] font-medium bg-white/85 border border-[#D4CEFA] text-[#5B52E5] px-2.5 py-0.5 rounded-full">
                  {institution.code}
                </span>
              ) : null}
            </div>
            <p className="text-sm text-[#4F5570] mt-1">
              Signed in as <span className="font-semibold text-[#181A33]">{user?.full_name}</span>
              {isSchoolAdmin ? " · School Admin scope" : " · Department Admin scope"}
              {institution ? ` · ${institution.name}` : ""}
            </p>
          </div>

          {units.length > 0 ? (
            <div className="rounded-[16px] bg-white/90 backdrop-blur-xs border border-white px-3.5 py-2 shadow-[0_6px_18px_-8px_rgba(24,26,51,0.12)] max-w-full">
              <AcademicUnitSelector
                units={units}
                selectedUnitId={selectedUnitId}
                onChange={setSelectedUnitId}
                label="Unit Summary"
              />
            </div>
          ) : null}
        </div>
      </section>

      {/* Institution Identity (when no units or compact summary) */}
      {!institution ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="Institution not initialized"
              description="No singleton institution record exists in the database yet."
            />
          </CardContent>
        </Card>
      ) : units.length === 0 ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#5B52E5]" />
                <CardTitle>Institution Identity</CardTitle>
              </div>
              {institution.code ? <Badge tone="lavender">{institution.code}</Badge> : null}
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                  <p className="text-xs font-medium text-[#5C6278]">Institution Name</p>
                  <p className="mt-1 text-base font-bold text-[#181A33]">{institution.name}</p>
                </div>
                <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                  <p className="text-xs font-medium text-[#5C6278]">Scoped Academic Units</p>
                  <p className="mt-1 text-base font-bold text-[#181A33]">0 assigned</p>
                </div>
                <div className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5">
                  <p className="text-xs font-medium text-[#5C6278]">Initialized</p>
                  <p className="mt-1 text-base font-bold text-[#181A33]">
                    {new Date(institution.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-10">
              <EmptyState
                title="No academic units assigned"
                description="Your administrator account is not currently scoped to any School or Department."
              />
            </CardContent>
          </Card>
        </>
      ) : (
        <>
          {kpiError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#B45309]/25 bg-[#FEF3C7] px-4 py-3 text-xs text-[#B45309]"
            >
              <span>
                Unable to load unit metrics{selectedUnit ? ` for ${selectedUnit.name}` : ""}:{" "}
                {kpiError}
              </span>
              <Button type="button" variant="secondary" size="sm" onClick={handleRetryKpis}>
                Retry Metrics
              </Button>
            </div>
          ) : null}

          {/* Stitch 4-Up Pastel Horizontal KPI Strip */}
          <section
            aria-label="Institution Metrics"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <Link
              to="/admin/teachers"
              className="group bg-[#EAE8FE] text-[#181A33] rounded-[18px] p-4 border border-[#E4E8F2] flex items-center justify-between gap-3 hover:-translate-y-0.5 hover:shadow-sm transition-all"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[12px] font-medium text-[#5C6278]">
                  Teachers{selectedUnit ? ` (${selectedUnit.code || selectedUnit.name})` : ""}
                </span>
                <span className="font-display text-[32px] leading-[38px] font-bold tabular-nums text-[#181A33]">
                  {teachersQuery.isLoading ? "…" : teachersQuery.isError ? "—" : teachers.length}
                </span>
                <span className="text-[12px] font-medium text-[#116530] truncate">
                  {teachersQuery.isLoading
                    ? "Loading..."
                    : teachersQuery.isError
                    ? "Unavailable"
                    : `${activeTeachersCount} active in unit`}
                </span>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#5B52E5] text-white shadow-xs">
                <Users className="h-6 w-6" />
              </span>
            </Link>

            <Link
              to="/admin/classes"
              className="group bg-[#E1F2FE] text-[#181A33] rounded-[18px] p-4 border border-[#E4E8F2] flex items-center justify-between gap-3 hover:-translate-y-0.5 hover:shadow-sm transition-all"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[12px] font-medium text-[#5C6278]">Enrolled Students</span>
                <span className="font-display text-[32px] leading-[38px] font-bold tabular-nums text-[#181A33]">
                  {classesQuery.isLoading ? "…" : classesQuery.isError ? "—" : totalStudentsInUnit}
                </span>
                <span className="text-[12px] font-medium text-[#116530] truncate">
                  {classesQuery.isLoading
                    ? "Loading..."
                    : classesQuery.isError
                    ? "Unavailable"
                    : `Across ${classes.length} ${classes.length === 1 ? "class" : "classes"}`}
                </span>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#4A80E8] text-white shadow-xs">
                <BookOpen className="h-6 w-6" />
              </span>
            </Link>

            <Link
              to="/admin/units"
              className="group bg-[#FCE9DC] text-[#181A33] rounded-[18px] p-4 border border-[#E4E8F2] flex items-center justify-between gap-3 hover:-translate-y-0.5 hover:shadow-sm transition-all"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[12px] font-medium text-[#5C6278]">Academic Units</span>
                <span className="font-display text-[32px] leading-[38px] font-bold tabular-nums text-[#181A33]">
                  {units.length}
                </span>
                <span className="text-[12px] font-medium text-[#181A33] truncate">
                  {schoolCount} school{schoolCount === 1 ? "" : "s"} · {departmentCount} dept
                  {departmentCount === 1 ? "" : "s"}
                </span>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#E9782D] text-white shadow-xs">
                <FolderTree className="h-6 w-6" />
              </span>
            </Link>

            <Link
              to="/admin/semesters"
              className="group bg-[#E0F7E6] text-[#181A33] rounded-[18px] p-4 border border-[#E4E8F2] flex items-center justify-between gap-3 hover:-translate-y-0.5 hover:shadow-sm transition-all"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[12px] font-medium text-[#5C6278]">Semesters</span>
                <span className="font-display text-[32px] leading-[38px] font-bold tabular-nums text-[#181A33]">
                  {semestersQuery.isLoading ? "…" : semestersQuery.isError ? "—" : semesters.length}
                </span>
                <span className="text-[12px] font-medium text-[#116530] truncate">
                  {activeSemester ? activeSemester.name : "No active term"}
                </span>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#116530] text-white shadow-xs">
                <CalendarDays className="h-6 w-6" />
              </span>
            </Link>
          </section>

          {/* Stitch 2-Column Asymmetric Management Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-5 items-stretch">
            {/* Left Column */}
            <div className="flex flex-col gap-5 min-w-0">
              {/* Academic Units Overview */}
              <Card>
                <CardHeader>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Academic Units Within Your Scope</CardTitle>
                      <span className="font-mono text-[11px] font-medium bg-[#E0F7E6] text-[#116530] px-2.5 py-0.5 rounded-full">
                        1 Subject = 1 Teacher
                      </span>
                    </div>
                    <p className="text-xs text-[#5C6278] mt-0.5">
                      {institution.name} · Initialized{" "}
                      {new Date(institution.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Link
                    to="/admin/units"
                    className="inline-flex items-center gap-1 rounded-full bg-[#EAE8FE] px-3.5 py-1.5 text-xs font-semibold text-[#5B52E5] hover:bg-[#5B52E5] hover:text-white transition-colors"
                  >
                    Open Unit Hierarchy
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto rounded-[14px] border border-[#E4E8F2]">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#EEF1F8]/90 border-b border-[#E4E8F2]">
                        <tr>
                          <th className="px-4 py-2.5 text-[12px] font-semibold text-[#5C6278]">
                            Academic Unit
                          </th>
                          <th className="px-4 py-2.5 text-[12px] font-semibold text-[#5C6278]">
                            Code
                          </th>
                          <th className="px-4 py-2.5 text-[12px] font-semibold text-[#5C6278]">
                            Type
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E8F2]">
                        {units.map((unit) => (
                          <tr
                            key={unit.id}
                            className={`hover:bg-[#F4F6FB] transition-colors ${
                              unit.id === selectedUnitId ? "bg-[#EAE8FE]/25" : ""
                            }`}
                          >
                            <td className="px-4 py-3 text-sm font-semibold text-[#181A33]">
                              {unit.name}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#5C6278]">
                              {unit.code || "—"}
                            </td>
                            <td className="px-4 py-3">
                              <Badge
                                tone={unit.unit_type === "school" ? "lavender" : "blue"}
                                className="capitalize"
                              >
                                {unit.unit_type}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Classes Overview Card */}
              <Card className="flex-1">
                <CardHeader>
                  <div>
                    <CardTitle>Classes Overview</CardTitle>
                    <p className="text-xs text-[#5C6278] mt-0.5">
                      {classes.length} class{classes.length === 1 ? "" : "es"} in{" "}
                      {selectedUnit?.name || "selected unit"}
                    </p>
                  </div>
                  <Link
                    to="/admin/classes"
                    className="rounded-full bg-[#EAE8FE] px-3.5 py-1.5 text-xs font-semibold text-[#5B52E5] hover:bg-[#5B52E5] hover:text-white transition-colors"
                  >
                    Manage Classes
                  </Link>
                </CardHeader>
                <CardContent>
                  {classesQuery.isLoading ? (
                    <LoadingState message="Loading classes..." />
                  ) : classes.length === 0 ? (
                    <EmptyState
                      title="No classes in this unit yet"
                      description="Create a class to add subjects, assign teachers, and enroll students."
                      action={
                        <Link
                          to="/admin/classes"
                          className="inline-flex items-center rounded-full bg-[#5B52E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4B42D6]"
                        >
                          Open Classes &rarr;
                        </Link>
                      }
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {classes.slice(0, 6).map((cls) => (
                        <Link
                          key={cls.id}
                          to="/admin/classes"
                          className="p-4 rounded-[14px] bg-[#F4F6FB] border border-[#E4E8F2] hover:border-[#5B52E5]/40 hover:bg-white transition-all flex flex-col gap-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-medium text-[#5B52E5]">
                              {cls.join_code}
                            </span>
                            <Badge tone={cls.semester_name ? "mint" : "neutral"}>
                              {cls.semester_name || "No term"}
                            </Badge>
                          </div>
                          <h3 className="font-display text-[14px] font-semibold text-[#181A33] truncate">
                            {cls.name}
                          </h3>
                          <p className="text-xs text-[#5C6278] tabular-nums">
                            {cls.student_count} student{cls.student_count === 1 ? "" : "s"} ·{" "}
                            {cls.assignment_count} assignment{cls.assignment_count === 1 ? "" : "s"}
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Spotlight Banner + Quick Actions + Unit Summary */}
            <aside className="flex flex-col gap-5">
              {/* Dark Spotlight Card */}
              <div className="bg-[#181A33] text-white rounded-[18px] p-5 flex flex-col gap-4 relative overflow-hidden">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] bg-white/15 px-2.5 py-0.5 rounded-full">
                    {activeSemester ? activeSemester.academic_year : "Academic Setup"}
                  </span>
                  <CalendarDays className="h-5 w-5 text-[#EAE8FE]" />
                </div>
                <div>
                  <h2 className="font-display text-[18px] font-semibold leading-snug">
                    {activeSemester ? activeSemester.name : "Configure Active Semester"}
                  </h2>
                  <p className="text-xs text-white/75 mt-1">
                    {activeSemester
                      ? `Running ${activeSemester.start_date} to ${activeSemester.end_date} · ${activeSemester.student_count} enrolled across ${activeSemester.assignment_count} assignment${activeSemester.assignment_count === 1 ? "" : "s"}.`
                      : "Create a term inside your academic unit so classes can be linked to a semester schedule."}
                  </p>
                </div>
                <Link
                  to="/admin/semesters"
                  className="w-full py-2.5 px-4 rounded-full bg-[#5B52E5] text-white text-center text-[13px] font-semibold hover:bg-[#4B42D6] transition-colors"
                >
                  {activeSemester ? "View Semesters" : "Create Semester"}
                </Link>
              </div>

              {/* Administrative Quick Actions */}
              <Card>
                <CardHeader className="mb-3">
                  <CardTitle>Administrative Actions</CardTitle>
                </CardHeader>
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    to="/admin/units"
                    className="p-3 rounded-[14px] bg-[#EAE8FE] text-[#181A33] text-xs font-semibold flex items-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    <Network className="h-4 w-4 text-[#5B52E5] shrink-0" />
                    <span>Manage Units</span>
                  </Link>
                  <Link
                    to="/admin/teachers"
                    className="p-3 rounded-[14px] bg-[#E1F2FE] text-[#181A33] text-xs font-semibold flex items-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    <UserPlus className="h-4 w-4 text-[#4A80E8] shrink-0" />
                    <span>Teachers</span>
                  </Link>
                  <Link
                    to="/admin/semesters"
                    className="p-3 rounded-[14px] bg-[#E0F7E6] text-[#181A33] text-xs font-semibold flex items-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    <CalendarPlus className="h-4 w-4 text-[#116530] shrink-0" />
                    <span>Semesters</span>
                  </Link>
                  <Link
                    to="/admin/classes"
                    className="p-3 rounded-[14px] bg-[#FCE9DC] text-[#181A33] text-xs font-semibold flex items-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    <School className="h-4 w-4 text-[#E9782D] shrink-0" />
                    <span>Classes</span>
                  </Link>
                </div>
              </Card>

              {/* Selected Unit Faculty Snapshot */}
              <Card className="flex-1">
                <CardHeader className="mb-3">
                  <CardTitle>Unit Faculty Snapshot</CardTitle>
                  <span className="text-xs font-medium text-[#5C6278]">
                    {selectedUnit?.code || selectedUnit?.name || ""}
                  </span>
                </CardHeader>
                <CardContent>
                  {teachersQuery.isLoading ? (
                    <LoadingState message="Loading faculty..." />
                  ) : teachers.length === 0 ? (
                    <p className="text-xs text-[#5C6278]">
                      No teachers provisioned for this unit yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {teachers.slice(0, 4).map((t) => (
                        <div key={t.id} className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5] text-xs font-bold">
                              {t.full_name
                                .split(/\s+/)
                                .map((p) => p[0])
                                .join("")
                                .slice(0, 2)
                                .toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#181A33] truncate">
                                {t.full_name}
                              </p>
                              <p className="text-[11px] text-[#5C6278] truncate">
                                {t.assigned_subject_count} assigned subject
                                {t.assigned_subject_count === 1 ? "" : "s"}
                              </p>
                            </div>
                          </div>
                          <Badge tone={t.is_active ? "mint" : "red"}>
                            {t.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
