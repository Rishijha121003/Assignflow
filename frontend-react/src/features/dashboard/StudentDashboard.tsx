import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Clock,
  Database,
  FileText,
  GraduationCap,
  Home,
  MoreHorizontal,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import type { StudentDashboardResponse } from "@/types/dashboard";
import { type PastelTone } from "./components/DashboardPrimitives";
import { formatDueDate, getDeadlineBadge } from "./utils/dashboardFormatters";

type LearningTab = "classes" | "upcoming" | "completed";

const CARD_TONES: PastelTone[] = ["blue", "green", "purple", "orange"];

const PASTEL_CARD_CLASSES: Record<
  PastelTone,
  { card: string; iconBg: string; bar: string; pill: string }
> = {
  blue: {
    card: "bg-[#EEF5FF] border-[#DCE8FF]",
    iconBg: "bg-white/90 text-[#3478F6]",
    bar: "bg-[#3478F6]",
    pill: "bg-[#E8F1FF] text-[#3478F6]",
  },
  green: {
    card: "bg-[#EAF9F1] border-[#D3F1E1]",
    iconBg: "bg-white/90 text-[#10B981]",
    bar: "bg-[#10B981]",
    pill: "bg-[#E7F8F0] text-[#059669]",
  },
  purple: {
    card: "bg-[#F3EEFE] border-[#E4DAFC]",
    iconBg: "bg-white/90 text-[#7C3AED]",
    bar: "bg-[#7C3AED]",
    pill: "bg-[#F1EAFE] text-[#7C3AED]",
  },
  orange: {
    card: "bg-[#FFF5E8] border-[#FBE3C5]",
    iconBg: "bg-white/90 text-[#F59E0B]",
    bar: "bg-[#F59E0B]",
    pill: "bg-[#FFF1E4] text-[#EA580C]",
  },
};

function getWeekDays() {
  const today = new Date();
  const day = today.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(today);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(today.getDate() + diffToMon);

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return {
      key: d.toISOString().slice(0, 10),
      weekday: d.toLocaleDateString(undefined, { weekday: "short" }),
      dateNum: d.getDate(),
      isToday: d.toDateString() === today.toDateString(),
    };
  });
}

export function StudentDashboard({ data }: { data: StudentDashboardResponse }) {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<LearningTab>("classes");
  const statusSummary = data.submission_status;

  const initials = (data.user.full_name || "S")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const completionPct =
    statusSummary.total > 0
      ? Math.round((statusSummary.submitted / statusSummary.total) * 100)
      : 0;

  const releasedWithGrades = data.recently_submitted.filter(
    (s) => s.status === "Released" && s.grade !== null && s.max_marks > 0
  );
  const averageScorePct =
    releasedWithGrades.length > 0
      ? Math.round(
          releasedWithGrades.reduce(
            (sum, s) => sum + ((s.grade ?? 0) / s.max_marks) * 100,
            0
          ) / releasedWithGrades.length
        )
      : null;

  const weekDays = useMemo(() => getWeekDays(), []);
  const weekLabel = useMemo(() => {
    if (weekDays.length < 7) return "This Week";
    const start = new Date(weekDays[0].key + "T00:00:00");
    const end = new Date(weekDays[6].key + "T00:00:00");
    return `${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
  }, [weekDays]);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (completionPct / 100) * circumference;

  const dueCount = data.upcoming_assignments.length;

  return (
    <>
      {/* Mobile Reference Layout (< md) */}
      <div className="md:hidden space-y-4">
        <h1 className="sr-only">Student Dashboard</h1>

        <Link
          to="/calendar"
          className="relative block overflow-hidden rounded-2xl bg-gradient-to-br from-[#5B47C5] via-[#4D38B8] to-[#3B2694] px-4 py-4 text-white shadow-[0_14px_30px_-10px_rgba(46,26,107,0.42)]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/15 blur-xl"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[17px] font-bold tracking-tight">My Class Calendar</p>
              <p className="text-xs text-indigo-100/95 mt-0.5">
                {dueCount > 0
                  ? `${dueCount} ${dueCount === 1 ? "Assignment" : "Assignments"} Due`
                  : "View schedule & deadlines"}
              </p>
              <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-100">
                View schedule &rarr;
              </span>
            </div>
            <div className="flex h-14 w-14 shrink-0 flex-col overflow-hidden rounded-2xl bg-white/95 text-[#3B2694] shadow-md -rotate-6">
              <div className="h-3.5 w-full bg-[#6D55B5]" />
              <div className="flex-1 grid grid-cols-3 gap-1 p-1.5 items-center justify-items-center">
                <span className="h-1.5 w-1.5 rounded-xs bg-[#C4B5FD]" />
                <span className="h-1.5 w-1.5 rounded-xs bg-[#C4B5FD]" />
                <span className="h-1.5 w-1.5 rounded-xs bg-[#6D55B5]" />
                <span className="h-1.5 w-1.5 rounded-xs bg-[#C4B5FD]" />
                <span className="h-1.5 w-1.5 rounded-xs bg-[#6D55B5]" />
                <span className="h-1.5 w-1.5 rounded-xs bg-[#C4B5FD]" />
              </div>
            </div>
          </div>
        </Link>

        <section className="space-y-2.5" aria-label="My Assignments">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#111B3A]">My Assignments</h2>
            <Link
              to="/assignments"
              className="inline-flex min-h-11 items-center text-xs font-semibold text-slate-600 hover:text-[#2E1A6B]"
            >
              See All
            </Link>
          </div>

          {data.upcoming_assignments.length === 0 && data.recently_submitted.length === 0 ? (
            <div className="rounded-2xl border border-[#ECEAF6] bg-white p-4 text-center space-y-2 shadow-2xs">
              <p className="text-sm font-bold text-[#111B3A]">All caught up!</p>
              <p className="text-xs text-slate-500">No assignments or submissions yet.</p>
              <Link
                to="/assignments"
                className="inline-flex min-h-11 items-center rounded-full bg-[#EDE9FE] px-4 text-xs font-semibold text-[#2E1A6B]"
              >
                Open Assignments &rarr;
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.upcoming_assignments.slice(0, 2).map((item) => {
                const badge = getDeadlineBadge(item.days_left);
                return (
                  <Link
                    key={`up-${item.id}`}
                    to="/assignments"
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECEAF6] bg-white p-3.5 shadow-[0_4px_16px_-6px_rgba(17,27,58,0.06)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FDE8D7] text-[#C26A27]">
                        <FileText className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#111B3A] break-words [overflow-wrap:anywhere]">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {item.class_name} &middot; {formatDueDate(item.due_date)}
                        </p>
                        <span className="mt-1 inline-flex rounded-full bg-[#FDE8D7] px-2.5 py-0.5 text-[10px] font-semibold text-[#A35218]">
                          {badge.label === "Overdue" ? "Overdue" : "Pending"}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#C26A27] shrink-0">
                      Submit &rsaquo;
                    </span>
                  </Link>
                );
              })}

              {data.recently_submitted
                .slice(0, Math.max(1, 3 - Math.min(2, data.upcoming_assignments.length)))
                .map((sub) => {
                  const isReleased = sub.status === "Released";
                  return (
                    <Link
                      key={`sub-${sub.id}`}
                      to="/submissions"
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECEAF6] bg-white p-3.5 shadow-[0_4px_16px_-6px_rgba(17,27,58,0.06)]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                            isReleased
                              ? "bg-[#DDF5E8] text-[#178752]"
                              : "bg-[#DFECFE] text-[#2F6FED]"
                          }`}
                        >
                          {isReleased ? (
                            <CheckSquare className="h-5 w-5" />
                          ) : (
                            <Database className="h-5 w-5" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-[#111B3A] break-words [overflow-wrap:anywhere]">
                            {sub.assignment_title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {sub.class_name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            {!isReleased ? (
                              <span className="text-xs text-slate-500">
                                {formatDueDate(sub.submitted_at)}
                              </span>
                            ) : null}
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                isReleased
                                  ? "bg-[#DDF5E8] text-[#178752]"
                                  : "bg-[#DFECFE] text-[#2557B8]"
                              }`}
                            >
                              {isReleased
                                ? sub.grade !== null
                                  ? `Graded · ${sub.grade}/${sub.max_marks}`
                                  : "Graded"
                                : "Submitted • Under Review"}
                            </span>
                          </div>
                        </div>
                      </div>
                      {isReleased ? (
                        <span className="text-xs font-semibold text-[#111B3A] underline underline-offset-2 shrink-0">
                          View Result
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
            </div>
          )}
        </section>

        <section
          className="rounded-2xl border border-[#ECEAF6] bg-white p-4 shadow-[0_4px_16px_-6px_rgba(17,27,58,0.06)] space-y-2.5"
          aria-label="Class Resources"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#111B3A]">Class Resources</h2>
            <Link
              to="/resources"
              className="inline-flex min-h-11 items-center text-xs font-semibold text-[#5B47C5]"
            >
              See All
            </Link>
          </div>
          <Link
            to="/resources"
            className="flex items-center justify-between gap-3 rounded-xl bg-[#F7F6FC] p-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDE9FE] text-[#5B47C5]">
                <BookOpen className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#111B3A]">Course Materials &amp; Notes</p>
                <p className="text-xs text-slate-500">
                  {data.my_classes.length} enrolled {data.my_classes.length === 1 ? "class" : "classes"}
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-[#2E1A6B] shrink-0">Open</span>
          </Link>
        </section>

        <Link
          to="/analytics"
          className="block rounded-2xl border border-[#ECEAF6] bg-white p-4 shadow-[0_4px_16px_-6px_rgba(17,27,58,0.06)] space-y-3"
          aria-label="My Progress Snapshot"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#111B3A]">My Progress</h2>
            <span className="text-xs font-semibold text-[#5B47C5]">Overview &rarr;</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#F7F6FC] px-3 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Completion</p>
              <p className="text-lg font-extrabold text-[#111B3A] mt-0.5">{completionPct}%</p>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#E5E0FA] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#5B47C5]"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
            <div className="rounded-xl bg-[#F2FBF6] px-3 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Average Score</p>
              <p className="text-lg font-extrabold text-[#178752] mt-0.5">
                {averageScorePct !== null ? `${averageScorePct}%` : "—"}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {data.metrics.submitted} of {data.metrics.total_assignments} submitted
              </p>
            </div>
          </div>
        </Link>
      </div>

      {/* Desktop & Tablet Layout (>= md) */}
      <div className="hidden md:grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Dark Navy Student Profile & Progress Rail */}
      <aside
        aria-label="Student Progress Summary"
        className="lg:col-span-3 rounded-[24px] bg-gradient-to-b from-[#111B3A] via-[#131F44] to-[#0D1530] p-5 text-white shadow-[0_18px_40px_-12px_rgba(17,27,58,0.45)] flex flex-col justify-between gap-4"
      >
        <div className="space-y-4">
          <div className="text-center">
            <div className="inline-flex items-center gap-2 text-sm font-bold tracking-tight text-white">
              <GraduationCap className="h-4 w-4 text-[#60A5FA]" />
              <span>Student Workspace</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Learn &bull; Grow &bull; Succeed</p>
          </div>

          {/* Student Avatar & Name */}
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-gradient-to-br from-[#3478F6] to-[#7C3AED] text-xl font-extrabold text-white ring-4 ring-white/10 shadow-lg">
                {initials}
              </div>
              <span
                aria-hidden="true"
                className="absolute top-0.5 right-0.5 h-3.5 w-3.5 rounded-full bg-emerald-400 ring-2 ring-[#111B3A]"
              />
            </div>
            <h1 className="mt-2.5 text-base font-bold text-white tracking-tight break-words [overflow-wrap:anywhere] max-w-full">
              {data.user.full_name}
            </h1>
            <p className="text-xs text-slate-400 truncate max-w-full mt-0.5">{data.user.email}</p>
            <span className="mt-2 inline-flex items-center rounded-full bg-[#3478F6]/25 border border-[#60A5FA]/30 px-3 py-0.5 text-[11px] font-semibold text-blue-200">
              {data.my_classes.length} {data.my_classes.length === 1 ? "Class" : "Classes"} Enrolled
            </span>
          </div>

          {/* Circular Overall Progress Ring */}
          <div className="flex flex-col items-center justify-center py-1">
            <div className="relative inline-flex items-center justify-center">
              <svg width="144" height="144" viewBox="0 0 144 144" className="-rotate-90">
                <defs>
                  <linearGradient id="studentDarkRing" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#818CF8" />
                  </linearGradient>
                </defs>
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="10"
                />
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="url(#studentDarkRing)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-3xl font-extrabold text-white tracking-tight">
                  {completionPct}%
                </span>
                <span className="text-[11px] font-medium text-slate-300">Overall Progress</span>
                <span className="text-[10px] text-slate-400">
                  {statusSummary.total > 0 ? "Keep it up!" : "No tasks yet"}
                </span>
              </div>
            </div>
          </div>

          {/* 4 Quick Icon Links */}
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              { to: "/dashboard", label: "Home", icon: Home },
              { to: "/classes", label: "Classes", icon: BookOpen },
              { to: "/assignments", label: "Tasks", icon: FileText },
              { to: "/submissions", label: "More", icon: MoreHorizontal },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  className={`group flex min-h-11 flex-col items-center justify-center gap-1.5 rounded-xl py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
                    isActive ? "font-semibold text-white" : "text-slate-300 hover:text-white"
                  }`}
                >
                  <span
                    className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-colors ${
                      isActive
                        ? "bg-[#3478F6] text-white shadow-sm"
                        : "bg-white/10 text-slate-200 group-hover:bg-white/20"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Bottom Motivation Block */}
        <div className="rounded-2xl bg-white/6 border border-white/10 p-3 flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white leading-snug">
              Better Learning, Brighter Future
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">
              Small steps every day lead to steady progress.
            </p>
          </div>
        </div>
      </aside>

      {/* Center + Right Content Area */}
      <div className="lg:col-span-9 grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Center Column */}
        <div className="xl:col-span-8 space-y-5">
          {/* My Learning / Classes Card with Tabs */}
          <Card>
            <CardHeader className="flex-wrap">
              <div className="flex items-center gap-4 flex-wrap">
                <CardTitle>My Learning</CardTitle>
                <div className="flex items-center gap-1 border-b border-transparent">
                  {(
                    [
                      ["classes", "In Progress"],
                      ["upcoming", "Upcoming"],
                      ["completed", "Completed"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveTab(key)}
                      className={`inline-flex min-h-11 sm:min-h-0 items-center px-3 sm:px-2.5 py-2 sm:py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        activeTab === key
                          ? "bg-[#E8F1FF] text-[#3478F6]"
                          : "text-[#64748B] hover:text-[#111B3A]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <Link
                to={activeTab === "classes" ? "/classes" : activeTab === "upcoming" ? "/assignments" : "/submissions"}
                className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-[#3478F6] hover:text-[#2563EB]"
              >
                View all &rarr;
              </Link>
            </CardHeader>

            <CardContent>
              {activeTab === "classes" ? (
                data.my_classes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-6 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF5FF] text-[#3478F6]">
                      <BookOpen className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-[#111B3A]">
                      No classes enrolled yet
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Join a class with an invite code from your teacher.
                    </p>
                    <Link
                      to="/classes"
                      className="mt-3 inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-xl bg-[#E8F1FF] px-4 sm:px-3.5 py-2.5 sm:py-1.5 text-xs font-semibold text-[#3478F6] hover:bg-[#DCE8FF] transition-colors"
                    >
                      Join a Class &rarr;
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {data.my_classes.slice(0, 4).map((cls, idx) => {
                      const tone = CARD_TONES[idx % CARD_TONES.length];
                      const style = PASTEL_CARD_CLASSES[tone];
                      return (
                        <Link
                          key={cls.id}
                          to="/classes"
                          className={`h-full flex flex-col justify-between rounded-2xl border p-4 transition-all hover:shadow-sm ${style.card}`}
                        >
                          <div>
                            <div
                              className={`flex h-9 w-9 items-center justify-center rounded-xl ${style.iconBg}`}
                            >
                              <BookOpen className="h-4 w-4" />
                            </div>
                            <div className="mt-3 text-sm font-bold text-[#111B3A] line-clamp-1">
                              {cls.name}
                            </div>
                            <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {cls.teacher_name}
                            </div>
                          </div>
                          <div className="mt-3 h-1.5 w-full rounded-full bg-white/80 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${style.bar}`}
                              style={{ width: `${Math.max(15, completionPct)}%` }}
                            />
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )
              ) : activeTab === "upcoming" ? (
                data.upcoming_assignments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-6 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF9F1] text-[#10B981]">
                      <ClipboardList className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-[#111B3A]">
                      No upcoming assignments
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      You are caught up on upcoming coursework.
                    </p>
                    <Link
                      to="/assignments"
                      className="mt-3 inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-xl bg-[#E8F1FF] px-4 sm:px-3.5 py-2.5 sm:py-1.5 text-xs font-semibold text-[#3478F6] hover:bg-[#DCE8FF] transition-colors"
                    >
                      Open Assignments &rarr;
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {data.upcoming_assignments.slice(0, 4).map((item, idx) => {
                      const tone = CARD_TONES[idx % CARD_TONES.length];
                      const style = PASTEL_CARD_CLASSES[tone];
                      const badge = getDeadlineBadge(item.days_left);
                      return (
                        <Link
                          key={item.id}
                          to="/assignments"
                          className={`h-full flex flex-col justify-between rounded-2xl border p-4 transition-all hover:shadow-sm ${style.card}`}
                        >
                          <div>
                            <div
                              className={`flex h-9 w-9 items-center justify-center rounded-xl ${style.iconBg}`}
                            >
                              <ClipboardList className="h-4 w-4" />
                            </div>
                            <div className="mt-3 text-sm font-bold text-[#111B3A] line-clamp-1">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {item.class_name}
                            </div>
                          </div>
                          <div className="mt-2.5 text-[11px] font-semibold text-[#111B3A]">
                            {badge.label}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )
              ) : data.recently_submitted.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-6 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F3EFFE] text-[#7C3AED]">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-bold text-[#111B3A]">
                    No completed submissions yet
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Your submitted assignments will appear here.
                  </p>
                  <Link
                    to="/submissions"
                    className="mt-3 inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-xl bg-[#E8F1FF] px-4 sm:px-3.5 py-2.5 sm:py-1.5 text-xs font-semibold text-[#3478F6] hover:bg-[#DCE8FF] transition-colors"
                  >
                    View Submissions &rarr;
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {data.recently_submitted.slice(0, 4).map((sub, idx) => {
                    const tone = CARD_TONES[idx % CARD_TONES.length];
                    const style = PASTEL_CARD_CLASSES[tone];
                    return (
                      <Link
                        key={sub.id}
                        to="/submissions"
                        className={`h-full flex flex-col justify-between rounded-2xl border p-4 transition-all hover:shadow-sm ${style.card}`}
                      >
                        <div>
                          <div
                            className={`flex h-9 w-9 items-center justify-center rounded-xl ${style.iconBg}`}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </div>
                          <div className="mt-3 text-sm font-bold text-[#111B3A] line-clamp-1">
                            {sub.assignment_title}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                            {sub.class_name}
                          </div>
                        </div>
                        <div className="mt-2.5 text-[11px] font-semibold text-[#111B3A]">
                          {sub.status === "Released" && sub.grade !== null
                            ? `${sub.grade} / ${sub.max_marks}`
                            : sub.status}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Statistics Card with Center Highlight Circle */}
          <Card>
            <CardHeader>
              <CardTitle>Statistics</CardTitle>
              <span className="rounded-full border border-[#E5ECFA] bg-[#F5F8FF] px-3 py-1 text-xs font-semibold text-[#111B3A]">
                This Semester
              </span>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4 items-center">
                <div className="min-w-0 flex flex-col items-center text-center gap-1">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8F1FF] text-[#3478F6]">
                    <ClipboardList className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] text-[#64748B]">Assignments</span>
                  <span className="text-base font-extrabold text-[#111B3A]">
                    {data.metrics.total_assignments} total
                  </span>
                  <span className="text-[11px] font-semibold text-[#3478F6]">
                    {data.metrics.pending} pending
                  </span>
                </div>

                <div className="min-w-0 flex flex-col items-center text-center gap-1">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E7F8F0] text-[#10B981]">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] text-[#64748B]">Completed</span>
                  <span className="text-base font-extrabold text-[#111B3A]">
                    {data.metrics.submitted} submitted
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-600">
                    {completionPct}% done
                  </span>
                </div>

                {/* Center Highlight Circle */}
                <div className="col-span-2 md:col-span-1 flex justify-center">
                  <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-gradient-to-b from-white to-[#EEF4FF] border-2 border-[#E5ECFA] shadow-sm text-center px-2">
                    <span className="text-[10px] font-semibold text-[#64748B]">Released</span>
                    <span className="text-2xl font-extrabold text-[#111B3A] leading-tight">
                      {data.metrics.released}
                    </span>
                    <Trophy className="h-4 w-4 text-amber-500 mt-0.5" />
                  </div>
                </div>

                <div className="min-w-0 flex flex-col items-center text-center gap-1">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FFF1E4] text-[#F59E0B]">
                    <Star className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] text-[#64748B]">Average Score</span>
                  <span className="text-base font-extrabold text-[#111B3A]">
                    {averageScorePct !== null ? `${averageScorePct}%` : "—"}
                  </span>
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    {releasedWithGrades.length > 0
                      ? `${releasedWithGrades.length} graded`
                      : "Awaiting release"}
                  </span>
                </div>

                <div className="min-w-0 flex flex-col items-center text-center gap-1">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F1EAFE] text-[#7C3AED]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] text-[#64748B]">In Review</span>
                  <span className="text-base font-extrabold text-[#111B3A]">
                    {data.metrics.pending_review}
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      data.metrics.overdue > 0 ? "text-red-600" : "text-emerald-600"
                    }`}
                  >
                    {data.metrics.overdue > 0 ? `${data.metrics.overdue} overdue` : "On track"}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Upcoming Schedule (Week Strip) */}
          <Card>
            <CardHeader className="flex-wrap">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#3478F6]" />
                <CardTitle>Upcoming schedule</CardTitle>
              </div>
              <span className="rounded-full border border-[#E5ECFA] bg-[#F5F8FF] px-3 py-1 text-xs font-semibold text-[#111B3A]">
                {weekLabel}
              </span>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
                {weekDays.map((d) => (
                  <div
                    key={d.key}
                    className={`min-w-0 rounded-xl py-2 px-0.5 sm:px-1 transition-colors ${
                      d.isToday
                        ? "bg-[#111B3A] text-white shadow-xs"
                        : "bg-[#F5F8FF]/70 text-[#111B3A]"
                    }`}
                  >
                    <div
                      className={`text-[10px] font-medium ${
                        d.isToday ? "text-blue-200" : "text-[#64748B]"
                      }`}
                    >
                      {d.weekday}
                    </div>
                    <div className="text-sm font-extrabold mt-0.5">{d.dateNum}</div>
                  </div>
                ))}
              </div>

              {data.upcoming_assignments.length === 0 ? (
                <p className="text-xs text-[#64748B] text-center py-2">
                  No assignments scheduled for this period.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {data.upcoming_assignments.slice(0, 4).map((item, idx) => {
                    const tone = CARD_TONES[idx % CARD_TONES.length];
                    const style = PASTEL_CARD_CLASSES[tone];
                    const badge = getDeadlineBadge(item.days_left);
                    return (
                      <Link
                        key={item.id}
                        to="/assignments"
                        className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 ${style.card}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.iconBg}`}
                          >
                            <FileText className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#111B3A] truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-[#64748B] truncate">
                              {formatDueDate(item.due_date)}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#111B3A]">
                          {badge.label}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="xl:col-span-4 space-y-5">
          {/* Upcoming Deadlines List */}
          <Card>
            <CardHeader>
              <CardTitle>Upcoming Deadlines</CardTitle>
              <Link
                to="/assignments"
                className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-[#3478F6] hover:text-[#2563EB]"
              >
                View all &rarr;
              </Link>
            </CardHeader>
            <CardContent>
              {data.upcoming_assignments.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-6 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF9F1] text-[#10B981]">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm font-bold text-[#111B3A]">All caught up!</p>
                  <p className="mt-1 text-xs text-[#64748B]">No pending deadlines right now.</p>
                  <Link
                    to="/assignments"
                    className="mt-3 inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-xl bg-[#E8F1FF] px-4 sm:px-3.5 py-2.5 sm:py-1.5 text-xs font-semibold text-[#3478F6] hover:bg-[#DCE8FF] transition-colors"
                  >
                    Open Assignments &rarr;
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.upcoming_assignments.slice(0, 4).map((item, idx) => {
                    const tone = CARD_TONES[idx % CARD_TONES.length];
                    const style = PASTEL_CARD_CLASSES[tone];
                    const badge = getDeadlineBadge(item.days_left);
                    return (
                      <Link
                        key={item.id}
                        to="/assignments"
                        className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#E5ECFA] bg-[#F5F8FF]/55 p-3 hover:bg-white hover:border-[#3478F6]/40 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${style.pill}`}
                          >
                            <BookOpen className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#111B3A] truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-[#64748B] truncate">
                              {item.teacher_name} &middot; {item.class_name}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {formatDueDate(item.due_date)}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${style.pill}`}
                        >
                          {badge.label}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Bottom-Right Feature Card */}
          <div className="rounded-[20px] border border-[#DCE8FF] bg-gradient-to-br from-[#EEF5FF] via-[#F5F8FF] to-[#E8F1FF] p-5 shadow-xs space-y-4">
            <div>
              <div className="text-xs font-semibold text-[#3478F6]">Stay on Track</div>
              <h2 className="text-lg font-extrabold text-[#111B3A] tracking-tight mt-0.5">
                Explore. Submit. Achieve.
              </h2>
              <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                Access course materials, upload assignments, and review released instructor feedback
                — all in one place.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <Link
                to="/assignments"
                className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 rounded-full bg-[#111B3A] px-4 py-2.5 sm:py-2 text-xs font-semibold text-white hover:bg-[#1E2B58] transition-colors"
              >
                <span>Open Assignments</span>
                <span>&rarr;</span>
              </Link>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[#3478F6] shadow-xs">
                <Award className="h-5 w-5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
