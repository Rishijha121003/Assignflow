import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Code2,
  Database,
  FileText,
  GraduationCap,
  Laptop,
  ListTodo,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import teacherHeroImg from "@/assets/teacher-hero.jpg";
import { Badge, ErrorState } from "@/components/ui/StateFeedback";
import type { AssignmentResponse } from "@/features/assignments/types/assignment";
import type { TeacherDashboardResponse } from "@/types/dashboard";
import { formatDueDate } from "./utils/dashboardFormatters";

export interface TeacherDashboardProps {
  data: TeacherDashboardResponse;
  semesterNames?: Record<number, string>;
  isInstitutional?: boolean;
  isCheckingInstitutionScope?: boolean;
  assignments?: AssignmentResponse[];
  isLoadingAssignments?: boolean;
  assignmentsError?: string | null;
  onRetryAssignments?: () => void;
}

const ASSIGNMENT_ICON_STYLES = [
  { bg: "bg-[#EAE8FE]", text: "text-[#5B52E5]", Icon: Code2 },
  { bg: "bg-[#E0F7E6]", text: "text-[#15803D]", Icon: Database },
  { bg: "bg-[#FCE9DC]", text: "text-[#E9782D]", Icon: Laptop },
  { bg: "bg-[#E1F2FE]", text: "text-[#4A80E8]", Icon: BookOpen },
] as const;

const DEADLINE_DOT_COLORS = [
  "bg-[#E11D48]",
  "bg-[#4A80E8]",
  "bg-[#7C3AED]",
  "bg-[#E9782D]",
] as const;

function getTeacherGreetingName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Teacher";
  const honorifics = new Set(["prof.", "prof", "dr.", "dr", "mr.", "mr", "ms.", "ms", "mrs.", "mrs"]);
  if (honorifics.has(parts[0].toLowerCase()) && parts.length >= 2) {
    return `${parts[0]} ${parts[parts.length - 1]}`;
  }
  return parts[0];
}

function formatShortDate(isoDate: string): string {
  if (!isoDate) return "No due date";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function getAssignmentDeadlineTag(dueDateIso: string, status: string): {
  label: string;
  className: string;
} {
  if (status === "draft") {
    return { label: "Draft", className: "bg-[#EAE8FE] text-[#5B52E5]" };
  }
  if (status === "closed") {
    return { label: "Closed", className: "bg-[#EEF1F8] text-[#5C6278]" };
  }
  const dueMs = new Date(dueDateIso).getTime();
  if (Number.isNaN(dueMs)) {
    return { label: "Active", className: "bg-[#E1F2FE] text-[#1E4E8C]" };
  }
  const diffDays = Math.ceil((dueMs - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: "Past Due", className: "bg-red-50 text-red-700" };
  }
  if (diffDays <= 2) {
    return { label: "Due Soon", className: "bg-[#FCE9DC] text-[#B45309]" };
  }
  return { label: "Upcoming", className: "bg-[#E1F2FE] text-[#1E4E8C]" };
}

function AcademicCalendarCard({ dueDates }: { dueDates: string[] }) {
  const [monthOffset, setMonthOffset] = useState(0);

  const { label, cells } = useMemo(() => {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const year = target.getFullYear();
    const month = target.getMonth();
    const firstWeekday = target.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const deadlineDayKeys = new Set(
      dueDates.map((d) => {
        const dt = new Date(d);
        return `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
      })
    );

    const grid: Array<{ day: number; inMonth: boolean; isToday: boolean; hasDue: boolean }> = [];
    for (let i = firstWeekday - 1; i >= 0; i--) {
      grid.push({ day: prevMonthDays - i, inMonth: false, isToday: false, hasDue: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday =
        year === now.getFullYear() && month === now.getMonth() && d === now.getDate();
      const hasDue = deadlineDayKeys.has(`${year}-${month}-${d}`);
      grid.push({ day: d, inMonth: true, isToday, hasDue });
    }
    while (grid.length < 35) {
      grid.push({
        day: grid.length - firstWeekday - daysInMonth + 1,
        inMonth: false,
        isToday: false,
        hasDue: false,
      });
    }
    return {
      label: target.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
      cells: grid.slice(0, 42),
    };
  }, [dueDates, monthOffset]);

  return (
    <section
      aria-label="Academic Calendar"
      className="relative rounded-[20px] border border-[#E4E8F2] bg-white p-5 shadow-[0_4px_20px_-6px_rgba(24,26,51,0.06)]"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#EAE8FE] text-[#5B52E5]">
            <CalendarDays className="h-4 w-4" />
          </span>
          <h2 className="font-display text-[17px] font-bold text-[#181A33]">Academic Calendar</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonthOffset((m) => m - 1)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E4E8F2] bg-[#F4F6FB] text-[#5C6278] hover:bg-[#EAE8FE] hover:text-[#5B52E5] transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonthOffset((m) => m + 1)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E4E8F2] bg-[#F4F6FB] text-[#5C6278] hover:bg-[#EAE8FE] hover:text-[#5B52E5] transition-colors cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <p className="text-center font-display text-[13px] font-bold text-[#181A33] mb-3">{label}</p>

      <div className="grid grid-cols-7 gap-y-1.5 text-center pr-0 sm:pr-[82px]">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((wd) => (
          <span key={wd} className="text-[11px] font-medium text-[#5C6278]">
            {wd}
          </span>
        ))}
        {cells.map((cell, idx) => (
          <span
            key={idx}
            className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[12px] tabular-nums transition-colors ${cell.isToday
              ? "bg-[#5B52E5] text-white font-bold shadow-xs"
              : cell.hasDue && cell.inMonth
                ? "bg-[#FCE9DC] text-[#B45309] font-semibold"
                : cell.inMonth
                  ? "text-[#181A33] font-medium"
                  : "text-[#5C6278]/40"
              }`}
          >
            {cell.day}
          </span>
        ))}
      </div>

      {/* Cute Decorative Sticky Note matching Reference */}
      <div
        aria-hidden="true"
        className="hidden sm:flex flex-col items-center justify-center text-center rotate-[4deg] absolute -right-3 bottom-7 w-[82px] rounded-[10px] border border-[#F5D6BC] bg-gradient-to-br from-[#FFF5EC] to-[#FCE9DC] px-1.5 py-2.5 shadow-[0_8px_20px_-6px_rgba(233,120,45,0.28)] pointer-events-none select-none"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-[#E9782D]/70 mb-1 shadow-2xs" />
        <p className="font-display text-[11px] leading-[13px] font-semibold text-[#181A33]">
          Keep up the great work!
        </p>
        <Sparkles className="h-3 w-3 text-[#E9782D] mt-1" />
      </div>
    </section>
  );
}

export function TeacherDashboard({
  data,
  semesterNames = {},
  isInstitutional,
  isCheckingInstitutionScope = false,
  assignments = [],
  isLoadingAssignments = false,
  assignmentsError = null,
  onRetryAssignments,
}: TeacherDashboardProps) {
  const greetingName = getTeacherGreetingName(data.user.full_name || "Teacher");
  const overview = data.submissions_overview;
  const assignedSubjects = data.assigned_class_subjects ?? [];
  const gradingQueue = useMemo(() => data.grading_queue ?? [], [data.grading_queue]);
  const resolvedInstitutional = isInstitutional ?? assignedSubjects.length > 0;
  const uniqueAssignedClassCount = new Set(assignedSubjects.map((item) => item.class_id)).size;
  const kpiClassCount =
    assignedSubjects.length > 0 ? uniqueAssignedClassCount : data.my_classes.length;

  const publishedPct =
    data.metrics.total_assignments > 0
      ? Math.round((data.metrics.active_assignments / data.metrics.total_assignments) * 100)
      : 0;
  const gradedPct =
    overview.total > 0 ? Math.round((overview.graded / overview.total) * 100) : 0;

  const pendingAssignmentIds = useMemo(
    () => new Set(gradingQueue.map((q) => q.assignment_id)),
    [gradingQueue]
  );

  const featuredAssignments = useMemo(() => {
    const list = [...assignments];
    list.sort((a, b) => {
      const aPending = pendingAssignmentIds.has(a.id) ? 0 : 1;
      const bPending = pendingAssignmentIds.has(b.id) ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
    });
    return list.slice(0, 4);
  }, [assignments, pendingAssignmentIds]);

  const calendarDueDates = useMemo(() => {
    const fromDeadlines = data.upcoming_deadlines.map((d) => d.due_date);
    const fromAssignments = assignments.map((a) => a.due_date);
    return Array.from(new Set([...fromDeadlines, ...fromAssignments]));
  }, [data.upcoming_deadlines, assignments]);

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Welcome Hero Banner with 3D Teacher Illustration */}
      <section
        aria-label="Welcome Hero"
        className="relative overflow-hidden rounded-[22px] border border-[#E4E8F2] bg-gradient-to-r from-[#EAE8FE] via-[#F2F0FF] to-[#FCE9DC] px-5 py-6 sm:px-8 sm:py-7 min-h-[168px] md:min-h-[196px] flex items-center shadow-[0_6px_24px_-8px_rgba(91,82,229,0.14)]"
      >
        {/* Seamless right-aligned 3D teacher illustration */}
        <img
          src={teacherHeroImg}
          alt=""
          aria-hidden="true"
          style={{
            WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 30%, black 100%)",
            maskImage: "linear-gradient(to right, transparent 0%, black 30%, black 100%)",
          }}
          className="hidden md:block pointer-events-none select-none absolute -top-[14%] right-0 h-[120%] w-auto max-w-none"
        />

        <div className="relative z-10 max-w-xl flex flex-col items-start gap-2.5">
          <h1 className="font-display text-[26px] sm:text-[32px] leading-[34px] sm:leading-[38px] font-bold tracking-[-0.5px] text-[#181A33]">
            Welcome back, {greetingName}! <span aria-hidden="true">👋</span>
          </h1>
          <p className="text-sm sm:text-[15px] text-[#5C6278] leading-relaxed">
            {resolvedInstitutional
              ? "Here's what's happening with your assigned classes and assignments today."
              : "Here's what's happening with your classes and assignments today."}
          </p>

          <Link
            to="/grading"
            className="mt-1 inline-flex items-center gap-2 rounded-full bg-[#DDD8FE]/90 hover:bg-[#D0C8FD] border border-[#5B52E5]/15 px-3.5 py-2 text-xs sm:text-[13px] font-semibold text-[#181A33] transition-colors shadow-2xs"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5B52E5] text-white shrink-0">
              <CalendarClock className="h-3.5 w-3.5" />
            </span>
            <span>
              {data.metrics.pending_grading > 0
                ? `You have ${data.metrics.pending_grading} pending submission${data.metrics.pending_grading === 1 ? "" : "s"} to grade`
                : "All caught up — no pending submissions"}
            </span>
            <ChevronRight className="h-4 w-4 text-[#5B52E5]" />
          </Link>
        </div>
      </section>

      {/* 2. Four Pastel Horizontal Summary Cards */}
      <section
        aria-label="Teacher KPI Summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* Total Assignments */}
        <Link
          to="/assignments"
          className="group relative overflow-hidden rounded-[18px] border border-[#E4E8F2] bg-gradient-to-br from-[#F4F2FF] to-[#EAE8FE] p-4 flex items-center gap-3.5 shadow-[0_3px_14px_-4px_rgba(91,82,229,0.12)] hover:-translate-y-0.5 hover:shadow-sm transition-all"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#6D5CE7] text-white shadow-xs">
            <ClipboardList className="h-5 w-5" />
          </span>
          <div className="min-w-0 relative z-10">
            <span className="block text-[12px] font-semibold text-[#5C6278]">
              Total Assignments
            </span>
            <span className="block font-display text-[28px] leading-[32px] font-bold text-[#181A33] tabular-nums">
              {data.metrics.total_assignments}
            </span>
            <span className="block text-[11px] font-semibold text-[#116530] mt-0.5 truncate">
              {data.metrics.active_assignments} active ·{" "}
              {Math.max(0, data.metrics.total_assignments - data.metrics.active_assignments)}{" "}
              other
            </span>
          </div>
          <ClipboardList
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 -bottom-2 h-16 w-16 text-[#5B52E5]/10"
          />
        </Link>

        {/* Published */}
        <Link
          to="/assignments"
          className="group relative overflow-hidden rounded-[18px] border border-[#E4E8F2] bg-gradient-to-br from-[#F0FDF4] to-[#E0F7E6] p-4 flex items-center gap-3.5 shadow-[0_3px_14px_-4px_rgba(17,101,48,0.10)] hover:-translate-y-0.5 hover:shadow-sm transition-all"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#1FA36B] text-white shadow-xs">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div className="min-w-0 relative z-10">
            <span className="block text-[12px] font-semibold text-[#5C6278]">Published</span>
            <span className="block font-display text-[28px] leading-[32px] font-bold text-[#181A33] tabular-nums">
              {data.metrics.active_assignments}
            </span>
            <span className="block text-[11px] font-semibold text-[#116530] mt-0.5 truncate">
              {data.metrics.total_assignments > 0 ? `${publishedPct}% of total` : "No drafts yet"}
            </span>
          </div>
          <Send
            aria-hidden="true"
            className="pointer-events-none absolute -right-1 -bottom-2 h-16 w-16 text-[#116530]/10 -rotate-12"
          />
        </Link>

        {/* Pending Grading */}
        <Link
          to="/grading"
          className="group relative overflow-hidden rounded-[18px] border border-[#E4E8F2] bg-gradient-to-br from-[#FFF5ED] to-[#FCE9DC] p-4 flex items-center justify-between gap-2 shadow-[0_3px_14px_-4px_rgba(233,120,45,0.14)] hover:-translate-y-0.5 hover:shadow-sm transition-all"
        >
          <div className="flex items-center gap-3.5 min-w-0 relative z-10">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#E9782D] text-white shadow-xs">
              <Clock className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <span className="block text-[12px] font-semibold text-[#5C6278]">
                Pending Grading
              </span>
              <span className="block font-display text-[28px] leading-[32px] font-bold text-[#181A33] tabular-nums">
                {data.metrics.pending_grading}
              </span>
              <span className="block text-[11px] font-semibold text-[#C2410C] mt-0.5 truncate">
                {data.metrics.pending_grading > 0 ? "Needs attention" : "All caught up"}
              </span>
            </div>
          </div>
          <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#181A33] border border-[#E4E8F2] shadow-2xs group-hover:bg-[#E9782D] group-hover:text-white transition-colors">
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        {/* My Classes / Assigned Classes */}
        <Link
          to="/classes"
          className="group relative overflow-hidden rounded-[18px] border border-[#E4E8F2] bg-gradient-to-br from-[#EFF7FF] to-[#E1F2FE] p-4 flex items-center gap-3.5 shadow-[0_3px_14px_-4px_rgba(74,128,232,0.12)] hover:-translate-y-0.5 hover:shadow-sm transition-all"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#4A80E8] text-white shadow-xs">
            <Users className="h-5 w-5" />
          </span>
          <div className="min-w-0 relative z-10">
            <span className="block text-[12px] font-semibold text-[#5C6278]">
              {assignedSubjects.length > 0 || resolvedInstitutional
                ? "Assigned Classes"
                : "My Classes"}
            </span>
            <span className="block font-display text-[28px] leading-[32px] font-bold text-[#181A33] tabular-nums">
              {kpiClassCount}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] mt-0.5">
              {assignedSubjects.length > 0
                ? `${assignedSubjects.length} ${assignedSubjects.length === 1 ? "subject" : "subjects"}`
                : "View all →"}
            </span>
          </div>
          <Users
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 -bottom-2 h-16 w-16 text-[#4A80E8]/10"
          />
        </Link>
      </section>

      {/* 3. Main Asymmetric Workspace: Left (Assignments + Bottom Split) | Right (Calendar + Deadlines) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_344px] xl:grid-cols-[1fr_388px] gap-5 items-start">
        {/* Left Column */}
        <div className="flex flex-col gap-5 min-w-0">
          {/* My Teaching Assignments Card */}
          <section className="rounded-[20px] border border-[#E4E8F2] bg-white p-5 shadow-[0_4px_20px_-6px_rgba(24,26,51,0.06)] flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EAE8FE] text-[#5B52E5]">
                  <ListTodo className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-[18px] font-bold text-[#181A33] leading-snug">
                    My Teaching Assignments
                  </h2>
                  <p className="text-xs text-[#5C6278] mt-0.5">
                    Manage your assignments, track submissions and grade work.
                  </p>
                </div>
              </div>
              <Link
                to="/assignments"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B52E5] hover:underline whitespace-nowrap pt-1"
              >
                View All Assignments &rarr;
              </Link>
            </div>

            {isLoadingAssignments ? (
              <div className="space-y-3" aria-label="Loading assignments">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-[14px] bg-[#F4F6FB] border border-[#E4E8F2] animate-pulse"
                  />
                ))}
              </div>
            ) : assignmentsError ? (
              <ErrorState message={assignmentsError} onRetry={onRetryAssignments} />
            ) : featuredAssignments.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                {featuredAssignments.map((item, idx) => {
                  const style = ASSIGNMENT_ICON_STYLES[idx % ASSIGNMENT_ICON_STYLES.length];
                  const Icon = style.Icon;
                  const tag = getAssignmentDeadlineTag(item.due_date, item.status);
                  const needsGrade =
                    pendingAssignmentIds.has(item.id) || item.submission_count > 0;
                  const viewHref = item.class_id
                    ? `/assignments?class_id=${item.class_id}${item.subject_id ? `&subject_id=${item.subject_id}` : ""}`
                    : "/assignments";

                  return (
                    <div
                      key={item.id}
                      className="rounded-[14px] border border-[#E4E8F2] bg-[#FAFBFD] hover:bg-white hover:border-[#5B52E5]/30 px-4 py-3 flex flex-col md:flex-row md:items-center gap-3 md:gap-4 transition-all"
                    >
                      {/* Icon + Title */}
                      <div className="flex items-center gap-3 min-w-0 md:flex-[1.5]">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${style.bg} ${style.text}`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-display text-[14px] font-bold text-[#181A33] truncate">
                            {item.title}
                          </h3>
                          <p className="text-xs text-[#5C6278] truncate">
                            {item.class_name || "Standalone"} · {item.subject}
                          </p>
                        </div>
                      </div>

                      {/* Due Date + Status Tag */}
                      <div className="flex items-center gap-2 text-xs text-[#181A33] md:border-l md:border-[#E4E8F2] md:pl-4 shrink-0">
                        <Calendar className="h-3.5 w-3.5 text-[#5C6278] shrink-0" />
                        <span className="font-medium whitespace-nowrap">
                          Due: {formatShortDate(item.due_date)}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tag.className}`}
                        >
                          {tag.label}
                        </span>
                      </div>

                      {/* Submission Count */}
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#181A33] md:border-l md:border-[#E4E8F2] md:pl-4 shrink-0 tabular-nums">
                        <Users className="h-3.5 w-3.5 text-[#5C6278]" />
                        <span className="whitespace-nowrap">
                          {item.submission_count} Submission
                          {item.submission_count === 1 ? "" : "s"}
                        </span>
                      </div>

                      {/* Action Button */}
                      <div className="md:ml-auto shrink-0">
                        {needsGrade ? (
                          <Link
                            to={`/submissions?assignment_id=${item.id}`}
                            className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#6D5CE7] hover:bg-[#5B52E5] px-4 py-2 text-xs font-semibold text-white transition-colors w-full md:w-auto whitespace-nowrap"
                          >
                            Grade Now
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        ) : (
                          <Link
                            to={viewHref}
                            className="inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-[#EAE8FE] hover:bg-[#5B52E5] px-4 py-2 text-xs font-semibold text-[#5B52E5] hover:text-white transition-colors w-full md:w-auto whitespace-nowrap"
                          >
                            View
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : assignedSubjects.length > 0 ? null : isCheckingInstitutionScope ? (
              <p className="text-xs text-[#5C6278] py-4">Checking teaching schedule...</p>
            ) : resolvedInstitutional ? (
              <div className="flex flex-col items-center justify-center text-center py-7 px-4 rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5] mb-2">
                  <BookOpen className="h-5 w-5" />
                </span>
                <p className="text-sm font-bold text-[#181A33]">No teaching assignments yet</p>
                <p className="text-xs font-medium text-[#181A33]/80 mt-0.5">
                  No classes assigned yet
                </p>
                <p className="text-xs text-[#5C6278] mt-1 max-w-md">
                  An institution administrator assigns your classes and subjects.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Link
                    to="/assignments"
                    className="rounded-full bg-white border border-[#E4E8F2] px-3.5 py-1.5 text-xs font-semibold text-[#181A33] hover:border-[#5B52E5] hover:text-[#5B52E5] transition-colors"
                  >
                    Assignments
                  </Link>
                  <Link
                    to="/submissions"
                    className="rounded-full bg-white border border-[#E4E8F2] px-3.5 py-1.5 text-xs font-semibold text-[#181A33] hover:border-[#5B52E5] hover:text-[#5B52E5] transition-colors"
                  >
                    Submissions
                  </Link>
                </div>
              </div>
            ) : data.my_classes.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-7 px-4 rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5] mb-2">
                  <GraduationCap className="h-5 w-5" />
                </span>
                <p className="text-sm font-bold text-[#181A33]">No classes created yet</p>
                <p className="text-xs text-[#5C6278] mt-1">
                  Create your first class to publish assignments and invite students.
                </p>
                <Link
                  to="/classes"
                  className="mt-3 inline-flex items-center rounded-full bg-[#5B52E5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4B42D6]"
                >
                  Create Class &rarr;
                </Link>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center py-6 px-4 rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                <p className="text-sm font-bold text-[#181A33]">No assignments created yet</p>
                <p className="text-xs text-[#5C6278] mt-1">
                  Create your first assignment to track submissions here.
                </p>
                <Link
                  to="/assignments"
                  className="mt-3 inline-flex items-center rounded-full bg-[#5B52E5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4B42D6]"
                >
                  Create Assignment &rarr;
                </Link>
              </div>
            )}

            {/* Assigned Class + Subject Pairs (preserved for quick CST access & empty-assignment fallback) */}
            {assignedSubjects.length > 0 ? (
              <div className="pt-3 border-t border-[#E4E8F2] space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6278]">
                  Assigned Class &amp; Subjects
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {assignedSubjects.map((entry) => {
                    const semesterLabel =
                      entry.semester_id !== null
                        ? semesterNames[entry.semester_id] || `Semester #${entry.semester_id}`
                        : null;
                    return (
                      <div
                        key={`${entry.class_id}-${entry.subject_id}`}
                        className="rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#181A33]">
                              {entry.subject_name}
                            </span>
                            {semesterLabel ? <Badge tone="neutral">{semesterLabel}</Badge> : null}
                          </div>
                          <p className="text-[11px] text-[#5C6278] tabular-nums">
                            {entry.class_name} · {entry.student_count}{" "}
                            {entry.student_count === 1 ? "student" : "students"} ·{" "}
                            {entry.assignment_count}{" "}
                            {entry.assignment_count === 1 ? "assignment" : "assignments"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Link
                            to={`/assignments?class_id=${entry.class_id}&subject_id=${entry.subject_id}`}
                            className="rounded-full bg-white border border-[#E4E8F2] px-2.5 py-1 text-[11px] font-semibold text-[#181A33] hover:border-[#5B52E5] hover:text-[#5B52E5] transition-colors"
                          >
                            Assignments
                          </Link>
                          <Link
                            to={`/submissions?class_id=${entry.class_id}`}
                            className="rounded-full bg-white border border-[#E4E8F2] px-2.5 py-1 text-[11px] font-semibold text-[#181A33] hover:border-[#5B52E5] hover:text-[#5B52E5] transition-colors"
                          >
                            Submissions
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Pending Grading Queue notice when queue items exist (preserves direct deep-links & Re-eval badges) */}
            {gradingQueue.length > 0 ? (
              <div className="pt-3 border-t border-[#E4E8F2] space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6278]">
                    Pending Grading Queue
                  </p>
                  <Link
                    to="/grading"
                    className="text-[11px] font-semibold text-[#5B52E5] hover:underline"
                  >
                    Open Queue &rarr;
                  </Link>
                </div>
                <div className="space-y-2">
                  {gradingQueue.slice(0, 3).map((item) => (
                    <Link
                      key={item.id}
                      to={`/submissions?assignment_id=${item.assignment_id}`}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-[#E4E8F2] bg-[#FCE9DC]/35 px-3 py-2 hover:border-[#E9782D]/40 transition-colors"
                    >
                      <div className="min-w-0 text-xs">
                        <span className="font-semibold text-[#181A33]">{item.student_name}</span>
                        <span className="text-[#5C6278]">
                          {" "}
                          · {item.assignment_title} ({item.class_name})
                        </span>
                      </div>
                      {item.needs_reevaluation ? (
                        <Badge tone="amber">Re-eval</Badge>
                      ) : item.is_late ? (
                        <Badge tone="red">Late</Badge>
                      ) : (
                        <Badge tone="peach">Pending</Badge>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* Bottom Split: Recent Submissions + Teaching Insights */}
          <div className="grid grid-cols-1 md:grid-cols-[1.25fr_1fr] gap-5">
            {/* Recent Submissions */}
            <section className="rounded-[20px] border border-[#E4E8F2] bg-white p-5 shadow-[0_4px_20px_-6px_rgba(24,26,51,0.06)] flex flex-col gap-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[#EAE8FE] text-[#5B52E5]">
                    <Send className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-[17px] font-bold text-[#181A33] leading-tight">
                      Recent Submissions
                    </h2>
                    <p className="text-xs text-[#5C6278]">Your latest submission activity</p>
                  </div>
                </div>
                <Link
                  to="/submissions"
                  className="text-xs font-semibold text-[#5B52E5] hover:underline whitespace-nowrap"
                >
                  View All &rarr;
                </Link>
              </div>

              {data.recent_submissions.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center py-6 px-3 rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E0F7E6] text-[#116530] mb-1.5">
                    <FileText className="h-4 w-4" />
                  </span>
                  <p className="text-xs font-semibold text-[#181A33]">No recent activity</p>
                  <p className="text-[11px] text-[#5C6278] mt-0.5">
                    Student submissions will appear here once uploaded.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.recent_submissions.slice(0, 3).map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-[14px] border border-[#E4E8F2] bg-[#FAFBFD] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${sub.is_late
                            ? "bg-red-50 text-red-600"
                            : "bg-[#E0F7E6] text-[#15803D]"
                            }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-display text-[13px] font-bold text-[#181A33] truncate">
                            {sub.assignment_title}
                          </p>
                          <p className="text-[11px] text-[#5C6278] truncate">
                            {sub.student_name} · Submitted{" "}
                            {sub.relative_time || formatDueDate(sub.submitted_at)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sub.is_late
                            ? "bg-red-50 text-red-700"
                            : "bg-[#E0F7E6] text-[#116530]"
                            }`}
                        >
                          {sub.is_late ? "Late" : "On Time"}
                        </span>
                        <Link
                          to="/submissions"
                          className="rounded-full bg-[#EAE8FE] hover:bg-[#5B52E5] px-3 py-1 text-[11px] font-semibold text-[#5B52E5] hover:text-white transition-colors"
                        >
                          View Details &rarr;
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Teaching Insights (100% Real Backend Metrics Only) */}
            <section className="relative overflow-hidden rounded-[20px] border border-[#DCEFE6] bg-gradient-to-br from-[#F0FDF4] via-[#E6F8EE] to-[#E1F2FE] p-5 shadow-[0_4px_20px_-6px_rgba(17,101,48,0.10)] flex flex-col justify-between gap-4">
              <div className="relative z-10 flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-white/90 text-[#4A80E8] shadow-2xs">
                  <BarChart3 className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-[17px] font-bold text-[#181A33] leading-tight">
                    Teaching Insights
                  </h2>
                  <p className="text-xs text-[#5C6278]">Your teaching activity at a glance</p>
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-3 gap-2 pt-1">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#4A80E8] shadow-2xs shrink-0">
                      <Users className="h-3.5 w-3.5" />
                    </span>
                    <span className="font-display text-[20px] sm:text-[22px] font-bold text-[#181A33] tabular-nums">
                      {data.metrics.total_students}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#5C6278] leading-tight pl-0.5">
                    Total Students
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#15803D] shadow-2xs shrink-0">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </span>
                    <span className="font-display text-[20px] sm:text-[22px] font-bold text-[#181A33] tabular-nums">
                      {gradedPct}%
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#5C6278] leading-tight pl-0.5">
                    Grading Rate
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#E9782D] shadow-2xs shrink-0">
                      <Award className="h-3.5 w-3.5" />
                    </span>
                    <span className="font-display text-[20px] sm:text-[22px] font-bold text-[#181A33] tabular-nums">
                      {data.metrics.released}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#5C6278] leading-tight pl-0.5">
                    Grades Released
                  </span>
                </div>
              </div>

              <svg
                aria-hidden="true"
                viewBox="0 0 120 72"
                className="pointer-events-none absolute right-2 top-2 h-16 w-28 opacity-20"
              >
                <polyline
                  points="8,58 34,42 58,48 86,22 108,14"
                  fill="none"
                  stroke="#116530"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points="92,14 108,14 108,30"
                  fill="none"
                  stroke="#116530"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </section>
          </div>
        </div>

        {/* Right Sidebar Column: Academic Calendar + Upcoming Deadlines */}
        <aside aria-label="Calendar and Upcoming Deadlines" className="flex flex-col gap-5">
          <AcademicCalendarCard dueDates={calendarDueDates} />

          <section className="rounded-[20px] border border-[#E4E8F2] bg-white p-5 shadow-[0_4px_20px_-6px_rgba(24,26,51,0.06)] flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#FCE9DC] text-[#E9782D]">
                  <Clock className="h-4 w-4" />
                </span>
                <h2 className="font-display text-[17px] font-bold text-[#181A33]">
                  Upcoming Deadlines
                </h2>
              </div>
              <Link
                to="/assignments"
                className="text-xs font-semibold text-[#5B52E5] hover:underline whitespace-nowrap"
              >
                View All &rarr;
              </Link>
            </div>

            {data.upcoming_deadlines.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-6 px-3 rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                <CalendarClock className="h-5 w-5 text-[#5B52E5] mb-1.5" />
                <p className="text-xs font-semibold text-[#181A33]">No upcoming deadlines</p>
                <p className="text-[11px] text-[#5C6278] mt-0.5">
                  {resolvedInstitutional && assignedSubjects.length === 0
                    ? "Deadlines for your assigned subjects will appear here."
                    : "Publish an assignment with a due date to track it here."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.upcoming_deadlines.slice(0, 4).map((item, idx) => {
                  const isDueSoon = item.days_left >= 0 && item.days_left <= 2;
                  const isOverdue = item.days_left < 0;
                  return (
                    <Link
                      key={item.id}
                      to="/assignments"
                      className="flex items-center justify-between gap-2.5 rounded-[12px] p-2 hover:bg-[#F4F6FB] transition-colors"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${isOverdue
                            ? "bg-red-500"
                            : DEADLINE_DOT_COLORS[idx % DEADLINE_DOT_COLORS.length]
                            }`}
                        />
                        <div className="min-w-0">
                          <p className="font-display text-[13px] font-bold text-[#181A33] truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-[#5C6278] truncate">
                            {formatShortDate(item.due_date)} · {item.class_name}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 whitespace-nowrap ${isOverdue
                          ? "bg-red-50 text-red-700"
                          : isDueSoon
                            ? "bg-[#FCE9DC] text-[#B45309]"
                            : "bg-[#E1F2FE] text-[#1E4E8C]"
                          }`}
                      >
                        {isOverdue ? "Past Due" : isDueSoon ? "Due Soon" : "Upcoming"}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
