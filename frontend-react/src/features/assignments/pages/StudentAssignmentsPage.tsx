import {
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileUp,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { downloadAuthenticatedFile } from "@/lib/api/client";
import {
  useAssignmentClasses,
  useAssignmentsList,
  useMySubmissionsList,
} from "../hooks/useAssignments";
import type { AssignmentResponse, StudentSubmissionListItem } from "../types/assignment";
import { StudentSubmissionDialog } from "../components/StudentSubmissionDialog";

type StudentFilterTab = "all" | "upcoming" | "pending" | "submitted" | "evaluated";

export function StudentAssignmentsPage() {
  const assignmentsQuery = useAssignmentsList(true);
  const submissionsQuery = useMySubmissionsList(true);
  const classesQuery = useAssignmentClasses(true);

  const [activeTab, setActiveTab] = useState<StudentFilterTab>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [selectedAssignment, setSelectedAssignment] = useState<AssignmentResponse | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const classes = classesQuery.data ?? [];

  const submissionByAssignment = useMemo(() => {
    const map = new Map<number, StudentSubmissionListItem>();
    for (const sub of submissionsQuery.data ?? []) {
      map.set(sub.assignment_id, sub);
    }
    return map;
  }, [submissionsQuery.data]);

  const counts = useMemo(() => {
    let pending = 0;
    let submitted = 0;
    let evaluated = 0;
    for (const a of assignments) {
      const sub = submissionByAssignment.get(a.id);
      if (!sub) {
        pending += 1;
      } else if (sub.status === "released") {
        evaluated += 1;
        submitted += 1;
      } else {
        submitted += 1;
      }
    }
    return { total: assignments.length, pending, submitted, evaluated };
  }, [assignments, submissionByAssignment]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const query = searchTerm.trim().toLowerCase();
    return assignments.filter((a) => {
      if (query && !a.title.toLowerCase().includes(query) && !a.subject.toLowerCase().includes(query)) {
        return false;
      }
      if (classFilter !== "all" && String(a.class_id ?? "") !== classFilter) {
        return false;
      }
      const sub = submissionByAssignment.get(a.id);
      const isUpcoming = new Date(a.due_date).getTime() >= now;
      if (activeTab === "upcoming") return !sub && isUpcoming;
      if (activeTab === "pending") return !sub;
      if (activeTab === "submitted") return Boolean(sub);
      if (activeTab === "evaluated") return sub?.status === "released";
      return true;
    });
  }, [assignments, submissionByAssignment, activeTab, searchTerm, classFilter]);

  const isLoading = assignmentsQuery.isLoading || submissionsQuery.isLoading;
  const isError = assignmentsQuery.isError || submissionsQuery.isError;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          My Assignments
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          View coursework instructions, submit PDF/DOCX work, and check released grades.
        </p>
        <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Student Assignment Overview">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Assignments</span>
            <ClipboardList className="h-4 w-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.pending}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Submitted</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.submitted}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Evaluated</span>
            <Award className="h-4 w-4 text-slate-700" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2">{counts.evaluated}</div>
        </Card>
      </section>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["all", "All"],
              ["upcoming", "Upcoming"],
              ["pending", "Pending"],
              ["submitted", "Submitted"],
              ["evaluated", "Evaluated"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3478F6] ${
                activeTab === key
                  ? "bg-[#3478F6] text-white"
                  : "bg-[#F5F8FF] text-[#64748B] hover:bg-[#E8F1FF] hover:text-[#111B3A]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search assignments..."
              aria-label="Search assignments"
              className="h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            />
          </div>

          <select
            aria-label="Filter by class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-[#3478F6]"
          >
            <option value="all">All Enrolled Classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={String(cls.id)}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {downloadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-2.5 text-xs font-medium text-red-700">
          {downloadError}
        </div>
      ) : null}

      {isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading your assignments..." />
          </CardContent>
        </Card>
      ) : isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={
                assignmentsQuery.error?.message ??
                submissionsQuery.error?.message ??
                "Unable to load assignments."
              }
              onRetry={() => {
                void assignmentsQuery.refetch();
                void submissionsQuery.refetch();
              }}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No assignments found"
              description={
                assignments.length === 0
                  ? "Join a class or wait for your teacher to publish assignments."
                  : "No assignments match the selected filter."
              }
              action={
                assignments.length > 0 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setActiveTab("all");
                      setSearchTerm("");
                      setClassFilter("all");
                    }}
                  >
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const sub = submissionByAssignment.get(item.id);
            const isOverdue = !sub && new Date(item.due_date).getTime() < Date.now();
            const isReleased = sub?.status === "released";

            return (
              <Card key={item.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-slate-900 truncate">{item.title}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.class_name || "Class"} &middot; {item.subject} &middot; Unit {item.unit}
                      </p>
                    </div>
                    {sub ? (
                      <Badge tone={isReleased ? "emerald" : "amber"} className="shrink-0">
                        {isReleased ? "Evaluated" : "Submitted"}
                      </Badge>
                    ) : isOverdue ? (
                      <Badge tone="red" className="shrink-0">
                        Overdue
                      </Badge>
                    ) : (
                      <Badge tone="blue" className="shrink-0">
                        Upcoming
                      </Badge>
                    )}
                  </div>

                  {item.description ? (
                    <p className="text-xs text-slate-600 line-clamp-2">{item.description}</p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>
                      Due:{" "}
                      <strong className={isOverdue ? "text-red-600" : "text-slate-700"}>
                        {new Date(item.due_date).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </strong>
                    </span>
                    <span>Max Marks: {item.max_marks}</span>
                  </div>

                  {isReleased && sub ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/75 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between font-bold text-emerald-900">
                        <span>Released Grade</span>
                        <span>
                          {sub.grade !== null ? `${sub.grade} / ${sub.max_marks}` : "Released"}
                        </span>
                      </div>
                      {sub.feedback ? (
                        <p className="text-slate-700 mt-1 line-clamp-2">{sub.feedback}</p>
                      ) : null}
                    </div>
                  ) : sub ? (
                    <p className="text-xs text-slate-500">
                      Submitted {new Date(sub.submitted_at).toLocaleDateString()} &middot; Pending Review
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  {item.download_url ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDownloadError(null);
                        void downloadAuthenticatedFile(
                          item.download_url!,
                          item.file_name || `assignment_${item.id}.pdf`
                        ).catch((err) =>
                          setDownloadError(
                            err instanceof Error ? err.message : "Failed to download question PDF."
                          )
                        );
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Question PDF
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">No attachment</span>
                  )}

                  <Button
                    variant={sub ? "secondary" : "primary"}
                    size="sm"
                    onClick={() => setSelectedAssignment(item)}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    {sub ? "View Submission" : "Upload Work"}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <StudentSubmissionDialog
        assignment={selectedAssignment}
        onClose={() => setSelectedAssignment(null)}
      />
    </div>
  );
}
