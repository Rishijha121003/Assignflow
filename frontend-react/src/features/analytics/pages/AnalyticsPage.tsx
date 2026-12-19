import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  MessageSquare,
  SlidersHorizontal,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import { useClassesList, useClassSubjects } from "@/features/classes/hooks/useClasses";
import { StatusDistributionBar } from "@/features/dashboard/components/DashboardPrimitives";
import {
  useClassLeaderboard,
  useClassOverview,
  useStudentFeedback,
  useTeacherAlerts,
} from "../hooks/useAnalytics";

export function AnalyticsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAcademicRole = user?.role === "teacher" || user?.role === "student";
  const isTeacher = user?.role === "teacher";

  const classesQuery = useClassesList(Boolean(user && isAcademicRole));
  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);

  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [timeframe, setTimeframe] = useState<"week" | "month" | "all">("month");

  useEffect(() => {
    if (selectedClassId === null && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const subjectsQuery = useClassSubjects(selectedClassId, selectedClassId !== null);
  const subjects = subjectsQuery.data ?? [];

  const overviewQuery = useClassOverview(
    selectedClassId,
    selectedSubject || undefined,
    selectedClassId !== null
  );

  const effectiveLeaderboardSubject =
    selectedSubject || subjects[0]?.name || overviewQuery.data?.subject || "";

  const leaderboardQuery = useClassLeaderboard(
    selectedClassId,
    effectiveLeaderboardSubject,
    selectedClassId !== null && Boolean(effectiveLeaderboardSubject)
  );

  const alertsQuery = useTeacherAlerts(
    selectedClassId,
    selectedSubject || undefined,
    isTeacher && selectedClassId !== null
  );

  const studentFeedbackQuery = useStudentFeedback(
    selectedClassId,
    selectedSubject || undefined,
    user?.role === "student" && selectedClassId !== null
  );

  if (!isAcademicRole) {
    return <AccessRestrictedView role={user?.role} />;
  }

  const overview = overviewQuery.data;
  const dist = overview?.distribution;
  const distTotal = dist
    ? dist.grade_a + dist.grade_b + dist.grade_c + dist.grade_d + dist.grade_f
    : 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Mobile Overview Top Bar (< md) */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E6E3F5] bg-white text-[#111B3A] shadow-2xs cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h1 className="text-lg font-extrabold text-[#111B3A] tracking-tight">Overview</h1>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-label="Toggle filters"
            aria-expanded={mobileFiltersOpen}
            className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-2xs cursor-pointer ${
              mobileFiltersOpen
                ? "border-[#2E1A6B] bg-[#2E1A6B] text-white"
                : "border-[#E6E3F5] bg-white text-[#111B3A]"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        <div
          className="grid grid-cols-3 rounded-full border border-[#E6E3F5] bg-white p-1 shadow-2xs"
          role="tablist"
          aria-label="Overview timeframe"
        >
          {(
            [
              ["week", "Week"],
              ["month", "Month"],
              ["all", "All Time"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={timeframe === key}
              onClick={() => setTimeframe(key)}
              className={`min-h-10 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                timeframe === key ? "bg-[#2E1A6B] text-white shadow-xs" : "text-slate-600"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Header (>= md) + Collapsible Mobile Filters */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="hidden md:block">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Analytics
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isTeacher
              ? "Class performance, grade distributions, unit comparisons, and intervention alerts."
              : "Track class averages, your privacy-safe ranking, and released assessment feedback."}
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>

        <div
          className={`${
            mobileFiltersOpen ? "flex" : "hidden md:flex"
          } flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5`}
        >
          <select
            aria-label="Select class"
            value={selectedClassId ?? ""}
            onChange={(e) => {
              const val = e.target.value ? Number(e.target.value) : null;
              setSelectedClassId(val);
              setSelectedSubject("");
            }}
            className="h-11 sm:h-10 w-full sm:w-auto rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-800 outline-none focus:border-[#3478F6]"
          >
            {classes.length === 0 ? (
              <option value="">No classes available</option>
            ) : (
              classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))
            )}
          </select>

          <select
            aria-label="Select subject"
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="h-11 sm:h-10 w-full sm:w-auto rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-800 outline-none focus:border-[#3478F6]"
          >
            <option value="">All Subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.name}>
                {sub.name}
              </option>
            ))}
          </select>
        </div>
      </div>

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
              title="No classes to analyze"
              description={
                isTeacher
                  ? "Create a class and publish assignments to view analytics."
                  : "Join a class to view analytics and rankings."
              }
            />
          </CardContent>
        </Card>
      ) : overviewQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Computing analytics..." />
          </CardContent>
        </Card>
      ) : overviewQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={overviewQuery.error.message}
              onRetry={() => void overviewQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : overview ? (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Analytics KPIs">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Enrolled Students</span>
                <Users className="h-4 w-4 text-blue-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {overview.total_students}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Assessments</span>
                <ClipboardList className="h-4 w-4 text-slate-700" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {overview.total_assignments}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Class Average</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {overview.class_average_percentage !== null
                  ? `${overview.class_average_percentage}%`
                  : "N/A"}
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Compliance Rate</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">
                {overview.submission_compliance_rate}%
              </div>
            </Card>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-emerald-700" />
                  <CardTitle>Released Grade Distribution</CardTitle>
                </div>
                {isTeacher ? (
                  <span className="text-xs text-slate-500">
                    Pending: {overview.pending_submissions_count} &middot; Unreleased:{" "}
                    {overview.unreleased_grades_count}
                  </span>
                ) : null}
              </CardHeader>
              <CardContent>
                {dist ? (
                  <StatusDistributionBar
                    total={distTotal}
                    emptyMessage="No released grades available yet for distribution."
                    segments={[
                      { label: "A (90+)", count: dist.grade_a, barClass: "bg-emerald-500", dotClass: "bg-emerald-600" },
                      { label: "B (80-89)", count: dist.grade_b, barClass: "bg-blue-500", dotClass: "bg-blue-500" },
                      { label: "C (70-79)", count: dist.grade_c, barClass: "bg-amber-400", dotClass: "bg-amber-500" },
                      { label: "D/F (<70)", count: dist.grade_d + dist.grade_f, barClass: "bg-red-400", dotClass: "bg-red-500" },
                    ]}
                  />
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-emerald-700" />
                  <CardTitle>Leaderboard</CardTitle>
                </div>
                {leaderboardQuery.data ? (
                  <Badge tone={leaderboardQuery.data.is_public ? "emerald" : "neutral"}>
                    {leaderboardQuery.data.is_public ? "Public Top-N" : "Private"}
                  </Badge>
                ) : null}
              </CardHeader>
              <CardContent>
                {leaderboardQuery.isLoading ? (
                  <LoadingState message="Loading leaderboard..." />
                ) : leaderboardQuery.isError ? (
                  <ErrorState message={leaderboardQuery.error.message} />
                ) : !leaderboardQuery.data?.leaderboard.length ? (
                  <EmptyState
                    title="No released rankings yet"
                    description="Rankings appear once at least one unit grade is released."
                  />
                ) : (
                  <div className="space-y-2">
                    {!isTeacher && leaderboardQuery.data.my_rank ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3 py-2 text-xs flex items-center justify-between">
                        <span className="font-semibold text-emerald-900">Your Standing</span>
                        <span className="font-extrabold text-emerald-800">
                          Rank #{leaderboardQuery.data.my_rank} ({leaderboardQuery.data.my_percentage}%)
                        </span>
                      </div>
                    ) : null}
                    {leaderboardQuery.data.leaderboard.map((entry) => (
                      <div
                        key={`${entry.rank}-${entry.display_name}`}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between text-xs ${entry.is_self
                            ? "border-emerald-300 bg-emerald-50/60"
                            : "border-slate-200/75 bg-white/80"
                          }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-extrabold text-slate-700 w-5">#{entry.rank}</span>
                          <span className="font-semibold text-slate-900 truncate">
                            {entry.display_name}
                          </span>
                        </div>
                        <span className="font-bold text-emerald-800 shrink-0">
                          {entry.percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-700" />
                <CardTitle>Assessment &amp; Unit Performance</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {overview.unit_comparisons.length === 0 ? (
                <EmptyState
                  title="No assessments in this class"
                  description="Unit performance metrics will appear once assignments exist."
                />
              ) : (
                <Table>
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Unit</TableHeaderCell>
                      <TableHeaderCell>Assignment</TableHeaderCell>
                      <TableHeaderCell>Avg Score</TableHeaderCell>
                      <TableHeaderCell>Submissions</TableHeaderCell>
                      <TableHeaderCell>Released</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {overview.unit_comparisons.map((u, idx) => (
                      <TableRow key={`${u.unit}-${u.assignment_title}-${idx}`}>
                        <TableCell className="font-semibold text-slate-800">Unit {u.unit}</TableCell>
                        <TableCell className="font-medium text-slate-900">{u.assignment_title}</TableCell>
                        <TableCell>
                          {u.average_score !== null ? (
                            <span className="font-semibold text-emerald-800">
                              {u.average_score} / {u.max_marks} ({u.average_percentage}%)
                            </span>
                          ) : (
                            <span className="text-slate-400">No released grades</span>
                          )}
                        </TableCell>
                        <TableCell>{u.submission_count}</TableCell>
                        <TableCell>{u.released_count}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {isTeacher ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <CardTitle>Teacher Intervention Alerts</CardTitle>
                </div>
                {alertsQuery.data ? (
                  <span className="text-xs text-slate-500">
                    Ungraded: {alertsQuery.data.ungraded_count} &middot; Unreleased:{" "}
                    {alertsQuery.data.unreleased_count}
                  </span>
                ) : null}
              </CardHeader>
              <CardContent>
                {alertsQuery.isLoading ? (
                  <LoadingState message="Checking student alerts..." />
                ) : alertsQuery.isError ? (
                  <ErrorState message={alertsQuery.error.message} />
                ) : !alertsQuery.data?.at_risk_students.length ? (
                  <EmptyState
                    title="No at-risk alerts"
                    description="All enrolled students are currently on track."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {alertsQuery.data.at_risk_students.map((st) => (
                      <div
                        key={st.student_id}
                        className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">{st.student_name}</p>
                          <p className="text-slate-600">{st.reason}</p>
                        </div>
                        <Badge tone="amber">
                          {st.missing_units_count} missing
                          {st.provisional_percentage !== null
                            ? ` · ${st.provisional_percentage}%`
                            : ""}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-700" />
                  <CardTitle>My Released Assessment Feedback</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                {studentFeedbackQuery.isLoading ? (
                  <LoadingState message="Loading your feedback..." />
                ) : studentFeedbackQuery.isError ? (
                  <ErrorState message={studentFeedbackQuery.error.message} />
                ) : !studentFeedbackQuery.data?.length ? (
                  <EmptyState
                    title="No submissions in this class yet"
                    description="Your released grades and teacher feedback will appear here."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {studentFeedbackQuery.data.map((fb, idx) => (
                      <div
                        key={`${fb.unit}-${fb.assignment_title}-${idx}`}
                        className="rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 flex flex-wrap items-start justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-slate-900">
                            Unit {fb.unit}: {fb.assignment_title}
                          </p>
                          <p className="text-slate-600 mt-1">
                            {fb.status === "released"
                              ? fb.feedback || "No written feedback provided."
                              : "Grade and feedback remain hidden until released."}
                          </p>
                        </div>
                        <Badge tone={fb.status === "released" ? "emerald" : "amber"}>
                          {fb.status === "released" && fb.grade !== null
                            ? `${fb.grade} / ${fb.max_marks}`
                            : "Pending Review"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );
}

