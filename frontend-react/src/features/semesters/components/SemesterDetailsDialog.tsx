import { BookOpen, Calendar, Clock, FileText, Users } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { ApiError } from "@/lib/api/client";
import { useSemesterDashboard } from "../hooks/useSemesters";
import { isInstitutionalSemester, type SemesterResponse } from "../types/semester";

interface SemesterDetailsDialogProps {
  semester: SemesterResponse | null;
  onClose: () => void;
}

function getSemesterDetailsErrorMessage(err: Error): string {
  if (err instanceof ApiError && err.status === 403) {
    return "Access restricted: You are not assigned to any subject in this semester.";
  }
  if (err instanceof ApiError && err.status === 404) {
    return "Semester not found: It may have been removed or is no longer available.";
  }
  return err.message || "Unable to load semester details.";
}

function getUrgencyTone(urgency: string): "red" | "amber" | "blue" {
  if (urgency === "danger") return "red";
  if (urgency === "warning") return "amber";
  return "blue";
}

export function SemesterDetailsDialog({ semester, onClose }: SemesterDetailsDialogProps) {
  const qc = useQueryClient();
  const semesterId = semester?.id ?? null;
  const dashboardQuery = useSemesterDashboard(semesterId, Boolean(semester));

  useEffect(() => {
    if (
      dashboardQuery.isError &&
      dashboardQuery.error instanceof ApiError &&
      (dashboardQuery.error.status === 403 || dashboardQuery.error.status === 404)
    ) {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
    }
  }, [dashboardQuery.isError, dashboardQuery.error, qc]);

  if (!semester) return null;

  const activeSemester = dashboardQuery.data?.selected_semester ?? semester;
  const institutional = isInstitutionalSemester(activeSemester);
  const stats = dashboardQuery.data?.statistics;
  const subjects = dashboardQuery.data?.subjects ?? [];
  const upcomingDeadlines = dashboardQuery.data?.upcoming_deadlines ?? [];
  const recentSubmissions = dashboardQuery.data?.recent_submissions ?? [];

  return (
    <Dialog
      open={Boolean(semester)}
      onClose={onClose}
      title={activeSemester.name}
      description={`${activeSemester.academic_year} · ${activeSemester.program || "B.Tech CSE"}`}
      className="max-w-3xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/75 px-4 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={
                activeSemester.status === "active"
                  ? "emerald"
                  : activeSemester.status === "completed"
                    ? "blue"
                    : "neutral"
              }
              className="capitalize"
            >
              {activeSemester.status}
            </Badge>
            {activeSemester.is_finalized ? <Badge tone="emerald">Finalized</Badge> : null}
            {institutional ? <Badge tone="neutral">Institution Managed</Badge> : null}
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {activeSemester.start_date} &rarr; {activeSemester.end_date}
            </span>
          </div>
          {!institutional && activeSemester.teacher_name ? (
            <span>Owner: {activeSemester.teacher_name}</span>
          ) : null}
        </div>

        {institutional ? (
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/75 px-3.5 py-2.5 text-xs text-blue-900">
            Institutional semesters are managed by your Admin. Subject cards, counts, and deadlines
            below reflect only the classes and subjects assigned to you.
          </div>
        ) : null}

        {dashboardQuery.isLoading ? (
          <div className="py-8">
            <LoadingState message="Loading semester overview..." />
          </div>
        ) : dashboardQuery.isError ? (
          <ErrorState
            message={getSemesterDetailsErrorMessage(dashboardQuery.error)}
            onRetry={() => void dashboardQuery.refetch()}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="text-[11px] font-medium text-slate-500">
                  {institutional ? "Assigned Classes" : "Classes"}
                </div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">
                  {stats?.subject_count ?? activeSemester.subject_count}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="text-[11px] font-medium text-slate-500">Assignments</div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">
                  {stats?.assignment_count ?? activeSemester.assignment_count}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="text-[11px] font-medium text-slate-500">Submissions</div>
                <div className="text-xl font-extrabold text-slate-900 mt-1">
                  {stats?.submission_count ?? activeSemester.submission_count}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="text-[11px] font-medium text-slate-500">Completion Rate</div>
                <div className="text-xl font-extrabold text-emerald-800 mt-1">
                  {stats?.completion_rate_label ?? `${Math.round(activeSemester.completion_rate)}%`}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-blue-600" />
                  {institutional ? "Assigned Classes & Subjects" : "Classes in Semester"}
                </h3>
                <Link
                  to="/classes"
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  View Classes &rarr;
                </Link>
              </div>

              {subjects.length === 0 ? (
                <EmptyState
                  title="No classes in this semester"
                  description={
                    institutional
                      ? "No classes or subjects are currently assigned to you in this semester."
                      : "Link a class to this semester from the Classes page to track subject progress."
                  }
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {subjects.map((subj) => (
                    <div
                      key={subj.id}
                      className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 break-words [overflow-wrap:anywhere]">
                            {subj.name}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                            {subj.description || "Academic class"}
                          </p>
                        </div>
                        <Badge tone="emerald" className="shrink-0">
                          {subj.submission_rate_label}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            {subj.students_count} students
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5 text-slate-400" />
                            {subj.assignments_count} assignments
                          </span>
                        </div>
                        <Link
                          to={`/assignments?class_id=${subj.id}`}
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Assignments &rarr;
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                  Upcoming Deadlines
                </h3>
                {upcomingDeadlines.length === 0 ? (
                  <p className="rounded-xl border border-slate-200/75 bg-slate-50/70 px-3 py-3 text-xs text-slate-500">
                    No upcoming deadlines in this semester.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {upcomingDeadlines.map((dl) => (
                      <div
                        key={dl.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/75 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{dl.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {dl.class_name} &middot; {dl.due_date}
                          </div>
                        </div>
                        <Badge tone={getUrgencyTone(dl.badge_urgency)} className="shrink-0">
                          {dl.badge_label}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-emerald-600" />
                  Recent Submissions
                </h3>
                {recentSubmissions.length === 0 ? (
                  <p className="rounded-xl border border-slate-200/75 bg-slate-50/70 px-3 py-3 text-xs text-slate-500">
                    No submissions recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentSubmissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/75 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {sub.student_name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {sub.assignment_title} &middot; {sub.relative_time}
                          </div>
                        </div>
                        <Badge tone={sub.is_late ? "amber" : "neutral"} className="shrink-0">
                          {sub.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/70">
          <Link
            to="/reports"
            className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-emerald-700 hover:underline"
          >
            Open Semester Report &rarr;
          </Link>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
