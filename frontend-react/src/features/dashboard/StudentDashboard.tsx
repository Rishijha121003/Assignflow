import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Sparkles,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import studentHeroImg from "@/assets/student-hero.jpg";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import type { AssignmentResponse } from "@/features/assignments/types/assignment";
import type { StudentDashboardResponse } from "@/types/dashboard";
import { formatDueDate, getDeadlineBadge } from "./utils/dashboardFormatters";

function formatHeroDueDate(isoDate: string): string {
  if (!isoDate) return "No due date";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

type TodayFilter = "all" | "soon" | "later";

const CLASS_PASTELS = [
  "bg-[#EAE8FE] border-[#E4E8F2]",
  "bg-[#E1F2FE] border-[#E4E8F2]",
  "bg-[#E0F7E6] border-[#E4E8F2]",
  "bg-[#FCE9DC] border-[#E4E8F2]",
];

const ASSIGNMENT_PASTELS = [
  "bg-[#FCE9DC]/55 border-[#E4E8F2]",
  "bg-[#E1F2FE]/50 border-[#E4E8F2]",
  "bg-[#EAE8FE]/50 border-[#E4E8F2]",
];

export interface StudentDashboardProps {
  data: StudentDashboardResponse;
  assignments?: AssignmentResponse[];
}

export function StudentDashboard({ data, assignments = [] }: StudentDashboardProps) {
  const [filter, setFilter] = useState<TodayFilter>("all");
  const statusSummary = data.submission_status;

  const firstName = (data.user.full_name || "Student").trim().split(/\s+/)[0];
  const pendingCount = statusSummary.pending;

  const completionPct =
    statusSummary.total > 0
      ? Math.round((statusSummary.submitted / statusSummary.total) * 100)
      : 0;

  const releasedItems = useMemo(
    () =>
      data.recently_submitted.filter(
        (s) => s.status === "Released" && s.grade !== null && s.max_marks > 0
      ),
    [data.recently_submitted]
  );

  const latestFeedback = releasedItems[0] ?? null;
  const averageScorePct =
    releasedItems.length > 0
      ? Math.round(
          releasedItems.reduce((sum, s) => sum + ((s.grade ?? 0) / s.max_marks) * 100, 0) /
            releasedItems.length
        )
      : null;

  const sortedUpcoming = useMemo(
    () => [...data.upcoming_assignments].sort((a, b) => a.days_left - b.days_left),
    [data.upcoming_assignments]
  );

  const nextAction = sortedUpcoming[0] ?? null;

  const nextActionSubject = useMemo(() => {
    if (!nextAction) return null;
    const match = assignments.find((a) => a.id === nextAction.id);
    return match?.subject?.trim() || null;
  }, [assignments, nextAction]);

  const supportingMessage = useMemo(() => {
    if (pendingCount <= 0) {
      return "You're all caught up on coursework right now. Great work staying ahead!";
    }
    if (data.metrics.overdue > 0) {
      return `You have ${data.metrics.overdue} overdue task${data.metrics.overdue === 1 ? "" : "s"} to prioritize. Let's tackle them one at a time.`;
    }
    if (pendingCount === 1) {
      return "You have 1 task to complete. Let's finish it with confidence.";
    }
    if (pendingCount === 2) {
      return "You have a couple of things to complete. Let's take them one at a time.";
    }
    return `You have ${pendingCount} tasks to complete. Let's take them one at a time.`;
  }, [pendingCount, data.metrics.overdue]);

  const filteredUpcoming = useMemo(() => {
    if (filter === "soon") return sortedUpcoming.filter((item) => item.days_left <= 3);
    if (filter === "later") return sortedUpcoming.filter((item) => item.days_left > 3);
    return sortedUpcoming;
  }, [sortedUpcoming, filter]);

  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (completionPct / 100) * circumference;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* 1. Personal Welcome Hero */}
      <section
        aria-label="Personal Welcome"
        className="relative overflow-hidden rounded-[24px] border border-[#DBD6FA] bg-gradient-to-r from-[#DCD6FE] via-[#E3E5FA] via-[54%] to-[#E1F3FE] px-5 py-6 sm:px-8 sm:py-7 min-h-[268px] lg:min-h-[304px] flex items-center shadow-[0_8px_28px_-10px_rgba(91,82,229,0.18)]"
      >
        {/* Soft decorative lavender wave curve behind left content */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 320"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        >
          <path
            d="M0,220 C220,145 410,275 640,140 C760,70 840,0 890,0 L0,0 Z"
            fill="#CFC9FE"
            opacity="0.32"
          />
          <path
            d="M0,275 C180,210 380,295 590,190 C700,135 760,40 820,0 L820,0 L0,0 Z"
            fill="#DDD7FE"
            opacity="0.28"
          />
        </svg>

        {/* Seamless right-aligned student illustration */}
        <img
          src={studentHeroImg}
          alt=""
          aria-hidden="true"
          style={{
            WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 18%, black 100%)",
            maskImage: "linear-gradient(to right, transparent 0%, black 18%, black 100%)",
          }}
          className="hidden lg:block pointer-events-none select-none absolute inset-y-0 right-0 h-full w-auto max-w-none"
        />

        <div className="relative z-10 flex flex-col gap-3 w-full max-w-[680px] 2xl:max-w-[740px] min-w-0">
          {/* Top badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 border border-[#D4CEFA] px-3 py-1 text-[12px] font-semibold text-[#4C44C9] shadow-2xs">
              <GraduationCap className="h-3.5 w-3.5 text-[#5B52E5]" />
              Your Learning Space
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] border border-[#BBF7D0] px-3 py-1 text-[12px] font-semibold text-[#15803D] tabular-nums shadow-2xs">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {pendingCount === 0
                ? "All Caught Up"
                : `${pendingCount} Task${pendingCount === 1 ? "" : "s"} Pending`}
            </span>
          </div>

          {/* Greeting, Heading & Supporting Message */}
          <div className="space-y-0.5 pt-0.5">
            <h1 className="font-display text-[30px] sm:text-[36px] leading-[36px] sm:leading-[42px] font-bold tracking-[-0.6px] text-[#181A33]">
              Hey, {firstName}! <span aria-hidden="true">👋</span>
            </h1>
            <p className="font-display text-[17px] sm:text-[19px] leading-snug font-medium text-[#2A2D4F]">
              Ready to make today productive?
            </p>
            <p className="text-[13px] sm:text-sm text-[#4F5570] pt-0.5">
              {supportingMessage}
            </p>
          </div>

          {/* Next Task Card */}
          <div className="mt-1 w-full bg-white/95 backdrop-blur-xs border border-white rounded-[18px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-[0_8px_24px_-10px_rgba(24,26,51,0.12)]">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FCE9DC] text-[#E9782D] mt-0.5">
                {nextAction ? (
                  <Zap className="h-4.5 w-4.5 fill-[#E9782D]/20" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-[#15803D]" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                {nextAction ? (
                  <>
                    <span className="block text-[11px] font-semibold text-[#5C6278]">
                      Your Next Task
                    </span>
                    <p className="font-display text-[15px] font-bold text-[#181A33] truncate leading-snug">
                      {nextAction.title}
                    </p>
                    <p className="text-[12px] text-[#5C6278] leading-snug sm:truncate mt-0.5">
                      {nextAction.class_name}
                      {nextActionSubject ? ` · ${nextActionSubject}` : ""}
                      {" · "}Due {formatHeroDueDate(nextAction.due_date)}
                    </p>
                    {/* Subtle real submission completion progress bar */}
                    <div
                      aria-label={`Coursework progress: ${completionPct}%`}
                      className="mt-2 h-1.5 w-full max-w-[260px] rounded-full bg-[#ECEAFE] overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#7C6FF6] to-[#5B52E5] transition-all duration-300"
                        style={{ width: `${Math.max(4, completionPct)}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <span className="block text-[11px] font-semibold text-[#5C6278]">
                      Your Next Task
                    </span>
                    <p className="font-display text-[15px] font-bold text-[#181A33]">
                      All caught up!
                    </p>
                    <p className="text-[12px] text-[#5C6278] mt-0.5">
                      No pending assignments right now. Review your classes or released grades.
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              {nextAction ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold whitespace-nowrap ${
                    nextAction.days_left < 0
                      ? "bg-red-50 text-red-700"
                      : "bg-[#EAE8FE] text-[#5B52E5]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      nextAction.days_left < 0 ? "bg-red-600" : "bg-[#5B52E5]"
                    }`}
                  />
                  {nextAction.days_left < 0 ? "Overdue" : "Submission Pending"}
                </span>
              ) : null}

              <Link
                to="/assignments"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#6D5CE7] hover:bg-[#5B52E5] px-4 py-2.5 text-[12.5px] font-semibold text-white transition-colors shadow-[0_6px_16px_-6px_rgba(91,82,229,0.55)] whitespace-nowrap"
              >
                <span>{nextAction ? "View Assignment" : "View Assignments"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Bottom Caption */}
          <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#4F5570] pt-0.5">
            <Sparkles className="h-3.5 w-3.5 text-[#6D5CE7] shrink-0" />
            <span>Your academic journey, one task at a time.</span>
          </p>
        </div>
      </section>

      {/* 2-Column Asymmetric Student Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-5 items-start">
        {/* Left Column: What's Important Today + My Academic Space */}
        <div className="flex flex-col gap-5 min-w-0">
          {/* What's Important Today? */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="text-[19px]">What&apos;s Important Today?</CardTitle>
                <p className="text-xs text-[#5C6278] mt-0.5">
                  Your upcoming coursework, sorted by deadline
                </p>
              </div>
              <div
                className="flex items-center gap-1 rounded-full bg-[#EEF1F8] p-1 border border-[#E4E8F2]"
                role="tablist"
                aria-label="Filter today's assignments"
              >
                {(
                  [
                    ["all", `All (${sortedUpcoming.length})`],
                    ["soon", "Due Soon"],
                    ["later", "Upcoming"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      filter === key
                        ? "bg-white text-[#181A33] shadow-2xs font-semibold"
                        : "text-[#5C6278] hover:text-[#181A33]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {filteredUpcoming.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E0F7E6] text-[#116530] mb-2">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-[#181A33]">
                    {sortedUpcoming.length === 0
                      ? "No upcoming deadlines"
                      : "Nothing in this filter"}
                  </p>
                  <p className="text-xs text-[#5C6278] mt-1">
                    {sortedUpcoming.length === 0
                      ? "You are completely caught up on coursework."
                      : "Try viewing all upcoming assignments."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filteredUpcoming.slice(0, 5).map((item, idx) => {
                    const badge = getDeadlineBadge(item.days_left);
                    return (
                      <article
                        key={item.id}
                        className={`rounded-[16px] border p-4 flex flex-wrap items-center justify-between gap-3 hover:-translate-y-0.5 hover:shadow-xs transition-all ${ASSIGNMENT_PASTELS[idx % ASSIGNMENT_PASTELS.length]}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-medium bg-white border border-[#E4E8F2] text-[#5B52E5] px-2 py-0.5 rounded-full">
                              {item.class_name}
                            </span>
                            <span className="text-xs text-[#5C6278]">{item.teacher_name}</span>
                          </div>
                          <h3 className="font-display text-[15px] font-semibold text-[#181A33] mt-1 truncate">
                            {item.title}
                          </h3>
                          <p className="text-xs text-[#5C6278] mt-0.5">
                            Due {formatDueDate(item.due_date)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              item.days_left <= 1
                                ? "bg-[#FEF3C7] text-[#B45309]"
                                : "bg-white border border-[#E4E8F2] text-[#5B52E5]"
                            }`}
                          >
                            {badge.label}
                          </span>
                          <Link
                            to="/assignments"
                            className="rounded-full bg-[#5B52E5] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4B42D6] transition-colors"
                          >
                            Open
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* My Academic Space (Enrolled Classes) */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="text-[19px]">My Academic Space</CardTitle>
                <p className="text-xs text-[#5C6278] mt-0.5">
                  Your enrolled classes and instructors
                </p>
              </div>
              <Link
                to="/classes"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B52E5] hover:underline"
              >
                All {data.my_classes.length} {data.my_classes.length === 1 ? "Class" : "Classes"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            <CardContent>
              {data.my_classes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB]">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EAE8FE] text-[#5B52E5] mb-2">
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-[#181A33]">No classes enrolled yet</p>
                  <p className="text-xs text-[#5C6278] mt-1">
                    Join a class with an invite code from your teacher.
                  </p>
                  <Link
                    to="/classes"
                    className="mt-3 rounded-full bg-[#5B52E5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4B42D6]"
                  >
                    Join a Class &rarr;
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {data.my_classes.slice(0, 4).map((cls, idx) => (
                    <Link
                      key={cls.id}
                      to="/classes"
                      className={`rounded-[16px] border p-4 flex flex-col justify-between gap-3 hover:-translate-y-0.5 hover:shadow-xs transition-all ${CLASS_PASTELS[idx % CLASS_PASTELS.length]}`}
                    >
                      <div>
                        <span className="inline-flex items-center rounded-full bg-white border border-[#E4E8F2] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5B52E5]">
                          Enrolled
                        </span>
                        <h3 className="font-display text-[15px] font-semibold text-[#181A33] mt-2 line-clamp-1">
                          {cls.name}
                        </h3>
                        <p className="text-xs text-[#5C6278] mt-0.5 line-clamp-1">
                          {cls.description || "Academic class"}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[#E4E8F2]/80">
                        <span className="text-xs font-medium text-[#181A33] truncate">
                          {cls.teacher_name}
                        </span>
                        <ChevronRight className="h-4 w-4 text-[#5C6278] shrink-0" />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: My Progress + Recent Activity Timeline */}
        <aside aria-label="My Progress and Activity" className="flex flex-col gap-5 min-w-0">
          {/* My Progress */}
          <Card className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[17px] font-semibold text-[#181A33]">My Progress</h2>
              <span className="font-mono text-[11px] font-medium bg-[#E0F7E6] text-[#116530] px-2.5 py-0.5 rounded-full">
                {data.metrics.overdue > 0 ? "Action Needed" : "On Track"}
              </span>
            </div>

            {/* Momentum Ring */}
            <div className="rounded-[16px] border border-[#E4E8F2] bg-[#F4F6FB] p-4 flex items-center gap-4">
              <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
                <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                  <circle cx="40" cy="40" r={radius} fill="none" stroke="#E4E8F2" strokeWidth="8" />
                  <circle
                    cx="40"
                    cy="40"
                    r={radius}
                    fill="none"
                    stroke="#5B52E5"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                  />
                </svg>
                <span className="absolute font-display text-sm font-bold text-[#181A33] tabular-nums">
                  {completionPct}%
                </span>
              </div>
              <div className="min-w-0">
                <p className="font-display text-[15px] font-semibold text-[#181A33]">
                  {statusSummary.submitted} of {statusSummary.total} Completed
                </p>
                <p className="text-xs text-[#5C6278] mt-0.5">
                  {data.metrics.released} released · {data.metrics.pending_review} awaiting release
                  {averageScorePct !== null ? ` · Avg ${averageScorePct}%` : ""}
                </p>
              </div>
            </div>

            {/* 3 Gentle Milestone Counters */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-[12px] border border-[#E4E8F2] bg-[#E0F7E6]/65 p-2.5 text-center">
                <span className="block text-[11px] font-medium text-[#5C6278]">Submitted</span>
                <span className="font-display text-lg font-bold text-[#181A33] tabular-nums">
                  {data.metrics.submitted}
                </span>
              </div>
              <div className="rounded-[12px] border border-[#E4E8F2] bg-[#FCE9DC]/65 p-2.5 text-center">
                <span className="block text-[11px] font-medium text-[#5C6278]">Pending</span>
                <span className="font-display text-lg font-bold text-[#181A33] tabular-nums">
                  {data.metrics.pending}
                </span>
              </div>
              <div className="rounded-[12px] border border-[#E4E8F2] bg-[#EAE8FE]/75 p-2.5 text-center">
                <span className="block text-[11px] font-medium text-[#5C6278]">Released</span>
                <span className="font-display text-lg font-bold text-[#181A33] tabular-nums">
                  {data.metrics.released}
                </span>
              </div>
            </div>

            {/* Latest Released Feedback */}
            {latestFeedback ? (
              <Link
                to="/grades"
                className="rounded-[14px] border border-[#E4E8F2] bg-[#E0F7E6]/40 p-3.5 space-y-1 hover:border-[#116530]/35 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#116530]">
                    <Sparkles className="h-3.5 w-3.5" />
                    Latest Released Feedback
                  </span>
                  <span className="font-mono text-[11px] font-semibold bg-white border border-[#E4E8F2] text-[#116530] px-2 py-0.5 rounded-full tabular-nums">
                    {latestFeedback.grade}/{latestFeedback.max_marks}
                  </span>
                </div>
                <p className="font-display text-sm font-semibold text-[#181A33]">
                  {latestFeedback.assignment_title}
                </p>
                {latestFeedback.feedback ? (
                  <p className="text-xs text-[#5C6278] line-clamp-2">
                    &ldquo;{latestFeedback.feedback}&rdquo;
                  </p>
                ) : null}
              </Link>
            ) : (
              <Link
                to="/grades"
                className="rounded-[14px] border border-dashed border-[#E4E8F2] bg-[#F4F6FB] p-3.5 flex items-center justify-between gap-2 hover:bg-[#EAE8FE]/35 transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#5C6278]">
                  <Award className="h-4 w-4 text-[#5B52E5]" />
                  Released grades &amp; feedback will appear here
                </span>
                <ChevronRight className="h-4 w-4 text-[#5C6278]" />
              </Link>
            )}
          </Card>

          {/* Recent Activity Timeline */}
          <Card>
            <CardHeader className="mb-3">
              <CardTitle>Recent Activity</CardTitle>
              <Link
                to="/submissions"
                className="text-xs font-semibold text-[#5B52E5] hover:underline"
              >
                View All
              </Link>
            </CardHeader>
            <CardContent>
              {data.recently_submitted.length === 0 ? (
                <p className="text-xs text-[#5C6278] py-4 text-center">
                  Your recent submissions and released grades will appear here.
                </p>
              ) : (
                <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-[#E4E8F2]">
                  {data.recently_submitted.slice(0, 5).map((sub) => {
                    const released = sub.status === "Released";
                    return (
                      <div key={sub.id} className="relative">
                        <span
                          className={`absolute -left-6 top-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#E4E8F2] ${
                            released ? "bg-[#E0F7E6]" : "bg-[#EAE8FE]"
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              released ? "bg-[#116530]" : "bg-[#5B52E5]"
                            }`}
                          />
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#181A33] truncate">
                            {released
                              ? sub.grade !== null
                                ? `Grade released · ${sub.grade}/${sub.max_marks}`
                                : "Grade released"
                              : "Submitted · Under review"}
                          </span>
                          <span className="font-mono text-[10px] text-[#5C6278] shrink-0">
                            {formatDueDate(sub.submitted_at)}
                          </span>
                        </div>
                        <p className="text-xs text-[#5C6278] truncate">
                          {sub.assignment_title} · {sub.class_name}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
