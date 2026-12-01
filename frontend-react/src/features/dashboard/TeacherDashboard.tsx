import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  Laptop,
  Send,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import type { TeacherDashboardResponse } from "@/types/dashboard";
import {
  CircularProgressRing,
  DashboardHeader,
  KpiCard,
  ProgressMetricRow,
  type PastelTone,
} from "./components/DashboardPrimitives";
import { formatDueDate, getDeadlineBadge } from "./utils/dashboardFormatters";

const CLASS_TONES: PastelTone[] = ["blue", "green", "purple", "orange"];

const CLASS_CARD_STYLES: Record<PastelTone, { bg: string; iconBg: string; iconText: string }> = {
  blue: {
    bg: "bg-gradient-to-br from-[#F5F9FF] to-[#E8F1FF]/85 border-[#DCE8FF]",
    iconBg: "bg-white text-[#3478F6]",
    iconText: "text-[#3478F6]",
  },
  green: {
    bg: "bg-gradient-to-br from-[#F4FCF8] to-[#E7F8F0]/85 border-[#D5F2E4]",
    iconBg: "bg-white text-[#10B981]",
    iconText: "text-[#059669]",
  },
  purple: {
    bg: "bg-gradient-to-br from-[#F9F6FF] to-[#F1EAFE]/85 border-[#E5DBFC]",
    iconBg: "bg-white text-[#7C3AED]",
    iconText: "text-[#7C3AED]",
  },
  orange: {
    bg: "bg-gradient-to-br from-[#FFF9F4] to-[#FFF1E4]/85 border-[#FBE3CB]",
    iconBg: "bg-white text-[#F97316]",
    iconText: "text-[#EA580C]",
  },
};

const DEADLINE_PILL_STYLES: Record<string, string> = {
  red: "bg-red-50 text-red-600",
  amber: "bg-[#FFF1E4] text-[#EA580C]",
  blue: "bg-[#E8F1FF] text-[#3478F6]",
  emerald: "bg-[#E7F8F0] text-[#059669]",
  neutral: "bg-slate-100 text-slate-600",
};

export function TeacherDashboard({ data }: { data: TeacherDashboardResponse }) {
  const firstName = (data.user.full_name || "Teacher").trim().split(/\s+/)[0];
  const overview = data.submissions_overview;

  const overallPct =
    overview.total > 0 ? Math.round((overview.graded / overview.total) * 100) : 0;
  const releasedPct =
    overview.total > 0 ? Math.round((overview.released / overview.total) * 100) : 0;
  const activeAssignPct =
    data.metrics.total_assignments > 0
      ? Math.round((data.metrics.active_assignments / data.metrics.total_assignments) * 100)
      : 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      <DashboardHeader
        firstName={firstName}
        subtitle="Here's what's happening with your classes today."
        actions={
          <Link
            to="/analytics"
            className="md:hidden inline-flex min-h-11 items-center rounded-full border border-[#E6E3F5] bg-white px-3.5 text-xs font-semibold text-[#2E1A6B] shadow-2xs"
          >
            Overview
          </Link>
        }
      />

      <Link
        to="/calendar"
        className="md:hidden block rounded-2xl bg-gradient-to-br from-[#5B47C5] via-[#4832A8] to-[#2E1A6B] p-4 text-white shadow-[0_14px_30px_-10px_rgba(46,26,107,0.45)]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-bold tracking-tight">My Class Calendar</p>
            <p className="text-xs text-indigo-100/90 mt-0.5">
              {data.upcoming_deadlines.length > 0
                ? `${data.upcoming_deadlines.length} Assignments Due`
                : "View schedule & deadlines"}
            </p>
          </div>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white">
            <CalendarClock className="h-6 w-6" />
          </span>
        </div>
      </Link>

      <section
        aria-label="Teacher KPI Summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <KpiCard
          label="Total Classes"
          value={data.my_classes.length}
          icon={<Users className="h-5 w-5" />}
          tone="blue"
          meta="Active"
          to="/classes"
        />
        <KpiCard
          label="Total Students"
          value={data.metrics.total_students}
          icon={<GraduationCap className="h-5 w-5" />}
          tone="green"
          meta="Enrolled"
          to="/classes"
        />
        <KpiCard
          label="Pending Grading"
          value={data.metrics.pending_grading}
          icon={<FileText className="h-5 w-5" />}
          tone="purple"
          meta={`${data.metrics.released} released`}
          to="/submissions"
        />
        <KpiCard
          label="Upcoming Deadlines"
          value={data.upcoming_deadlines.length}
          icon={<Clock className="h-5 w-5" />}
          tone="orange"
          meta={`${data.metrics.active_assignments} active`}
          to="/assignments"
        />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#3478F6]" />
              <CardTitle>Overall Progress</CardTitle>
            </div>
            <span className="rounded-full border border-[#E5ECFA] bg-[#F5F8FF] px-3 py-1 text-xs font-semibold text-[#111B3A]">
              This Semester
            </span>
          </CardHeader>
          <CardContent className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8 pt-1">
            <CircularProgressRing
              percentage={overallPct}
              label="Overall Progress"
              caption={overview.total > 0 ? "Submissions graded" : "No submissions yet"}
            />

            <div className="flex-1 w-full space-y-4">
              <ProgressMetricRow
                icon={<CheckCircle2 className="h-4 w-4" />}
                tone="green"
                label="Submissions Graded"
                valueLabel={`${overview.graded} / ${overview.total}`}
                percentage={overallPct}
                barColorClass="bg-emerald-500"
                badgeText={`${overallPct}%`}
              />
              <ProgressMetricRow
                icon={<Send className="h-4 w-4" />}
                tone="blue"
                label="Grades Released"
                valueLabel={`${overview.released} / ${overview.total}`}
                percentage={releasedPct}
                barColorClass="bg-[#3478F6]"
                badgeText={`${releasedPct}%`}
              />
              <ProgressMetricRow
                icon={<ClipboardCheck className="h-4 w-4" />}
                tone="purple"
                label="Active Assignments"
                valueLabel={`${data.metrics.active_assignments} / ${data.metrics.total_assignments}`}
                percentage={activeAssignPct}
                barColorClass="bg-violet-500"
                badgeText={`${activeAssignPct}%`}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[#3478F6]" />
              <CardTitle>Upcoming Assignments</CardTitle>
            </div>
            <Link
              to="/assignments"
              className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-[#3478F6] hover:text-[#2563EB]"
            >
              View All &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {data.upcoming_deadlines.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-6 px-4 rounded-2xl border border-dashed border-[#E5ECFA] bg-[#F5F8FF]/55">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E8F1FF] text-[#3478F6] mb-2.5">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <p className="text-sm font-bold text-[#111B3A]">No upcoming deadlines</p>
                <p className="text-xs text-[#64748B] mt-1 max-w-xs">
                  Publish an assignment with a future due date to track it here.
                </p>
                <Link
                  to="/assignments"
                  className="mt-3 inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-full bg-[#3478F6] px-4 sm:px-3.5 py-2.5 sm:py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors"
                >
                  Create Assignment &rarr;
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {data.upcoming_deadlines.slice(0, 4).map((item, idx) => {
                  const badge = getDeadlineBadge(item.days_left);
                  const tone = CLASS_TONES[idx % CLASS_TONES.length];
                  const pillStyle = DEADLINE_PILL_STYLES[badge.tone] ?? DEADLINE_PILL_STYLES.neutral;
                  return (
                    <Link
                      key={item.id}
                      to="/assignments"
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5ECFA] bg-[#F5F8FF]/55 px-3.5 py-2.5 hover:border-[#3478F6]/40 hover:bg-white transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            tone === "blue"
                              ? "bg-[#E8F1FF] text-[#3478F6]"
                              : tone === "green"
                              ? "bg-[#E7F8F0] text-[#10B981]"
                              : tone === "purple"
                              ? "bg-[#F1EAFE] text-[#7C3AED]"
                              : "bg-[#FFF1E4] text-[#F97316]"
                          }`}
                        >
                          <FileText className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#111B3A] truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-[#64748B] truncate">
                            {item.class_name} &middot; Due: {formatDueDate(item.due_date)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${pillStyle}`}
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
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-[#3478F6]" />
              <CardTitle>Your Classes</CardTitle>
            </div>
            <Link
              to="/classes"
              className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-[#3478F6] hover:text-[#2563EB]"
            >
              View All &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {data.my_classes.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-6 px-4 rounded-2xl border border-dashed border-[#E5ECFA] bg-[#F5F8FF]/55">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E8F1FF] text-[#3478F6] mb-2.5">
                  <GraduationCap className="h-5 w-5" />
                </span>
                <p className="text-sm font-bold text-[#111B3A]">No classes created yet</p>
                <p className="text-xs text-[#64748B] mt-1 max-w-xs">
                  Create your first class to issue invite codes and publish assignments.
                </p>
                <Link
                  to="/classes"
                  className="mt-3 inline-flex min-h-11 sm:min-h-0 items-center gap-1 rounded-full bg-[#3478F6] px-4 sm:px-3.5 py-2.5 sm:py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors"
                >
                  Create Class &rarr;
                </Link>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${
                  data.my_classes.length >= 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"
                }`}
              >
                {data.my_classes.slice(0, 4).map((cls, idx) => {
                  const tone = CLASS_TONES[idx % CLASS_TONES.length];
                  const style = CLASS_CARD_STYLES[tone];
                  return (
                    <Link
                      key={cls.id}
                      to="/classes"
                      className={`group h-full flex flex-col justify-between rounded-2xl border p-4 transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6] ${style.bg}`}
                    >
                      <div>
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl shadow-2xs ${style.iconBg}`}
                        >
                          <Laptop className="h-4 w-4" />
                        </div>
                        <div className="mt-3 text-sm font-bold text-[#111B3A] line-clamp-2">
                          {cls.name}
                        </div>
                        {cls.description ? (
                          <div className="mt-0.5 text-[11px] text-[#64748B] truncate">
                            {cls.description}
                          </div>
                        ) : null}
                      </div>
                      <div className="mt-3 flex items-center justify-between text-xs font-semibold">
                        <span className={`inline-flex items-center gap-1 ${style.iconText}`}>
                          <Users className="h-3.5 w-3.5" />
                          {cls.student_count} Students
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#F97316]" />
              <CardTitle>Recent Activity</CardTitle>
            </div>
            <Link
              to="/submissions"
              className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-[#3478F6] hover:text-[#2563EB]"
            >
              View All &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {data.recent_submissions.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-6 px-4 rounded-2xl border border-dashed border-[#E5ECFA] bg-[#F5F8FF]/55">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FFF1E4] text-[#F97316] mb-2.5">
                  <Activity className="h-5 w-5" />
                </span>
                <p className="text-sm font-bold text-[#111B3A]">No recent activity</p>
                <p className="text-xs text-[#64748B] mt-1 max-w-xs">
                  Student submissions and grading updates will appear here.
                </p>
              </div>
            ) : (
              <div className="relative space-y-4 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-[#E5ECFA]">
                {data.recent_submissions.slice(0, 4).map((sub, idx) => {
                  const tone = CLASS_TONES[idx % CLASS_TONES.length];
                  return (
                    <div
                      key={sub.id}
                      className="relative flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${
                            tone === "green"
                              ? "bg-[#E7F8F0] text-[#10B981]"
                              : tone === "blue"
                              ? "bg-[#E8F1FF] text-[#3478F6]"
                              : tone === "purple"
                              ? "bg-[#F1EAFE] text-[#7C3AED]"
                              : "bg-[#FFF1E4] text-[#F97316]"
                          }`}
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 pt-0.5">
                          <div className="text-xs sm:text-sm font-semibold text-[#111B3A] line-clamp-2">
                            {sub.student_name} submitted {sub.assignment_title}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                            {sub.class_name} &middot; {sub.relative_time || formatDueDate(sub.submitted_at)}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#E8F1FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#3478F6] max-w-[130px] truncate mt-0.5">
                        {sub.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
