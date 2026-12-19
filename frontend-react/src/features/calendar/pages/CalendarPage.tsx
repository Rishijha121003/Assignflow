import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, List } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import {
  useAssignmentClasses,
  useAssignmentsList,
  useMySubmissionsList,
} from "@/features/assignments/hooks/useAssignments";
import type { AssignmentResponse, StudentSubmissionListItem } from "@/features/assignments/types/assignment";
import { AccessRestrictedView } from "@/features/auth/ProtectedRoute";
import { useAuth } from "@/features/auth/useAuth";
import {
  buildMonthGrid,
  formatLocalTime,
  formatMonthYear,
  toLocalDateKey,
} from "../utils/dateUtils";

type CalendarViewMode = "month" | "list";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function CalendarPage() {
  const { user } = useAuth();
  const isAcademicRole = user?.role === "teacher" || user?.role === "student";
  const isTeacher = user?.role === "teacher";

  const assignmentsQuery = useAssignmentsList(Boolean(user && isAcademicRole));
  const classesQuery = useAssignmentClasses(Boolean(user && isAcademicRole));
  const mySubmissionsQuery = useMySubmissionsList(user?.role === "student" && Boolean(user));

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);

  const [cursorYear, setCursorYear] = useState(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(today.getMonth());
  const [selectedDayKey, setSelectedDayKey] = useState(todayKey);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [classFilter, setClassFilter] = useState("all");

  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const classes = classesQuery.data ?? [];

  const submissionByAssignment = useMemo(() => {
    const map = new Map<number, StudentSubmissionListItem>();
    for (const sub of mySubmissionsQuery.data ?? []) {
      map.set(sub.assignment_id, sub);
    }
    return map;
  }, [mySubmissionsQuery.data]);

  const filteredAssignments = useMemo(() => {
    return assignments
      .filter((a) => (classFilter === "all" ? true : String(a.class_id ?? "") === classFilter))
      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime());
  }, [assignments, classFilter]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, AssignmentResponse[]>();
    for (const a of filteredAssignments) {
      const key = toLocalDateKey(a.due_date);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(a);
      map.set(key, list);
    }
    return map;
  }, [filteredAssignments]);

  const monthDays = useMemo(
    () => buildMonthGrid(cursorYear, cursorMonth),
    [cursorYear, cursorMonth]
  );

  const selectedDayEvents = eventsByDay.get(selectedDayKey) ?? [];

  const goPrevMonth = () => {
    if (cursorMonth === 0) {
      setCursorYear((y) => y - 1);
      setCursorMonth(11);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (cursorMonth === 11) {
      setCursorYear((y) => y + 1);
      setCursorMonth(0);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
    setSelectedDayKey(toLocalDateKey(now));
  };

  const getEventBadge = (a: AssignmentResponse): { label: string; tone: "emerald" | "amber" | "red" | "blue" | "neutral" } => {
    const isPast = new Date(a.due_date).getTime() < Date.now();
    if (isTeacher) {
      if (a.status === "draft") return { label: "Draft", tone: "amber" };
      if (a.status === "closed") return { label: "Closed", tone: "neutral" };
      return isPast ? { label: "Past Due", tone: "red" } : { label: "Active", tone: "emerald" };
    }
    const sub = submissionByAssignment.get(a.id);
    if (sub) {
      return sub.status === "released"
        ? { label: "Evaluated", tone: "emerald" }
        : { label: "Submitted", tone: "emerald" };
    }
    return isPast ? { label: "Overdue", tone: "red" } : { label: "Upcoming", tone: "blue" };
  };

  if (!isAcademicRole) {
    return <AccessRestrictedView role={user?.role} />;
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Calendar
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Assignment deadlines and submission schedule in your local timezone.
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
          <select
            aria-label="Filter calendar by class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="h-11 sm:h-10 w-full sm:w-auto rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={String(cls.id)}>
                {cls.name}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 sm:inline-flex rounded-[10px] border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`inline-flex min-h-11 sm:min-h-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 sm:py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === "month" ? "bg-[#3478F6] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex min-h-11 sm:min-h-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 sm:py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === "list" ? "bg-[#3478F6] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Agenda
            </button>
          </div>
        </div>
      </div>

      {assignmentsQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading assignment schedule..." />
          </CardContent>
        </Card>
      ) : assignmentsQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={assignmentsQuery.error.message}
              onRetry={() => void assignmentsQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : viewMode === "list" ? (
        <Card>
          <CardHeader>
            <CardTitle>Upcoming &amp; Past Deadlines ({filteredAssignments.length})</CardTitle>
            <Link
              to="/assignments"
              className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-emerald-700 hover:underline"
            >
              Open Assignments &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {filteredAssignments.length === 0 ? (
              <EmptyState
                title="No scheduled deadlines"
                description="Assignment deadlines will appear here once created."
              />
            ) : (
              <div className="space-y-2.5">
                {filteredAssignments.map((a) => {
                  const badge = getEventBadge(a);
                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200/80 bg-white/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                          {a.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 break-words [overflow-wrap:anywhere]">
                          {a.class_name || a.subject} &middot;{" "}
                          {new Date(a.due_date).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        <Link to="/assignments">
                          <Button variant="ghost" size="sm">
                            Open
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>{formatMonthYear(cursorYear, cursorMonth)}</CardTitle>
              <div className="flex items-center gap-1.5">
                <Button variant="secondary" size="sm" onClick={goPrevMonth} aria-label="Previous month">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="secondary" size="sm" onClick={goToday}>
                  Today
                </Button>
                <Button variant="secondary" size="sm" onClick={goNextMonth} aria-label="Next month">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="py-1">
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {monthDays.map((dayDate) => {
                  const key = toLocalDateKey(dayDate);
                  const inMonth = dayDate.getMonth() === cursorMonth;
                  const isToday = key === todayKey;
                  const isSelected = key === selectedDayKey;
                  const dayEvents = eventsByDay.get(key) ?? [];

                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={`${key}${dayEvents.length > 0 ? `, ${dayEvents.length} deadline(s)` : ""}`}
                      onClick={() => setSelectedDayKey(key)}
                      className={`min-h-[52px] sm:min-h-[84px] rounded-xl border p-1 sm:p-1.5 text-left transition-all flex flex-col justify-between items-center sm:items-stretch cursor-pointer ${
                        isSelected
                          ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                          : inMonth
                            ? "border-slate-200/80 bg-white/80 hover:border-slate-300"
                            : "border-slate-200/40 bg-slate-50/40 text-slate-400"
                      }`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          isToday ? "bg-[#3478F6] text-white" : "text-slate-700"
                        }`}
                      >
                        {dayDate.getDate()}
                      </span>

                      {dayEvents.length > 0 ? (
                        <>
                          <div className="sm:hidden flex items-center justify-center gap-0.5 pb-0.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            {dayEvents.length > 1 ? (
                              <span className="text-[10px] font-bold text-emerald-800 leading-none">
                                {dayEvents.length}
                              </span>
                            ) : null}
                          </div>
                          <div className="hidden sm:block space-y-0.5 w-full">
                            {dayEvents.slice(0, 2).map((ev) => (
                              <div
                                key={ev.id}
                                className="truncate rounded bg-emerald-100/85 px-1 py-0.5 text-[10px] font-semibold text-emerald-900"
                              >
                                {ev.title}
                              </div>
                            ))}
                            {dayEvents.length > 2 ? (
                              <div className="text-[10px] font-semibold text-slate-500 px-1">
                                +{dayEvents.length - 2} more
                              </div>
                            ) : null}
                          </div>
                        </>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-emerald-700" />
                <CardTitle>Deadlines on {selectedDayKey}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {selectedDayEvents.length === 0 ? (
                <EmptyState
                  title="No deadlines on this date"
                  description="Select a highlighted date to inspect assignment deadlines."
                />
              ) : (
                <div className="space-y-3">
                  {selectedDayEvents.map((ev) => {
                    const badge = getEventBadge(ev);
                    return (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-slate-200/80 bg-white/85 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                              {ev.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5 break-words [overflow-wrap:anywhere]">
                              {ev.class_name || ev.subject} &middot; Due {formatLocalTime(ev.due_date)}
                            </p>
                          </div>
                          <Badge tone={badge.tone} className="shrink-0">{badge.label}</Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-600">
                          <span>Max Marks: {ev.max_marks}</span>
                          {isTeacher ? (
                            <span>
                              {ev.submission_count}
                              {ev.total_students > 0 ? ` / ${ev.total_students}` : ""} submitted
                            </span>
                          ) : null}
                        </div>
                        <Link to="/assignments" className="block">
                          <Button variant="secondary" size="sm" className="w-full">
                            View in Assignments
                          </Button>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

