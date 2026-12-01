import { BookOpen, Eye, FileText, Plus, Search, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { ClassDetailsDialog } from "../components/ClassDetailsDialog";
import { JoinClassDialog } from "../components/JoinClassDialog";
import { useClassesList } from "../hooks/useClasses";
import type { ClassResponse } from "../types/class";

const CLASS_ICON_TONES = [
  "bg-[#EDE9FE] text-[#5B47C5]",
  "bg-[#DDF5E8] text-[#178752]",
  "bg-[#DFECFE] text-[#2F6FED]",
  "bg-[#FDE8D7] text-[#C26A27]",
] as const;

export function StudentClassesPage() {
  const classesQuery = useClassesList(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [joinOpen, setJoinOpen] = useState(false);
  const [inspectTarget, setInspectTarget] = useState<ClassResponse | null>(null);

  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return classes;
    return classes.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.description ?? "").toLowerCase().includes(query) ||
        (c.teacher_name ?? "").toLowerCase().includes(query)
    );
  }, [classes, searchTerm]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between gap-3 sm:items-end">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-3xl font-extrabold text-[#111B3A] sm:text-slate-900 tracking-tight">
            My Classes
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1 truncate sm:whitespace-normal">
            <span className="sm:hidden">Enrolled courses, instructors &amp; tasks</span>
            <span className="hidden sm:inline">
              View your enrolled classes, instructors, subjects, and class assignments.
            </span>
          </p>
          <div className="hidden sm:block h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>
        <Button
          variant="primary"
          onClick={() => setJoinOpen(true)}
          className="shrink-0 rounded-full bg-[#2E1A6B] border-[#2E1A6B] hover:bg-[#231354] sm:rounded-[10px] sm:bg-[#3478F6] sm:border-[#3478F6] sm:hover:bg-[#2563EB]"
        >
          <Plus className="h-4 w-4" />
          Join Class
        </Button>
      </div>

      <Card className="p-0 sm:p-4 border-0 sm:border bg-transparent sm:bg-white/94 shadow-none sm:shadow-xs">
        <div className="relative sm:max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search enrolled classes or instructors..."
            aria-label="Search enrolled classes"
            className="h-11 sm:h-10 w-full rounded-2xl sm:rounded-[10px] border border-[#ECEAF6] sm:border-slate-200 bg-white pl-10 sm:pl-9 pr-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 shadow-[0_4px_16px_-6px_rgba(17,27,58,0.06)] sm:shadow-none outline-none focus:border-[#5B47C5] sm:focus:border-[#3478F6]"
          />
        </div>
      </Card>

      {classesQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading your enrolled classes..." />
          </CardContent>
        </Card>
      ) : classesQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={classesQuery.error.message}
              onRetry={() => void classesQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10">
            <EmptyState
              title="No enrolled classes"
              description={
                classes.length === 0
                  ? "Join a class using an invite code from your teacher."
                  : "No enrolled classes match your search."
              }
              action={
                classes.length === 0 ? (
                  <Button variant="primary" size="sm" onClick={() => setJoinOpen(true)}>
                    Join Class
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {filtered.map((cls, idx) => {
            const iconTone = CLASS_ICON_TONES[idx % CLASS_ICON_TONES.length];
            return (
              <Card
                key={cls.id}
                className="flex flex-col justify-between gap-3.5 sm:gap-4 rounded-2xl border-[#ECEAF6] sm:border-[#E5ECFA]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:hidden ${iconTone}`}
                      >
                        <BookOpen className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-base font-bold text-[#111B3A] sm:text-slate-900 break-words [overflow-wrap:anywhere]">
                          {cls.name}
                        </h2>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {cls.teacher_name ? (
                            <Badge tone="emerald" className="capitalize">
                              <UserCheck className="h-3 w-3 mr-1" />
                              {cls.teacher_name}
                            </Badge>
                          ) : null}
                          {cls.semester_name ? (
                            <Badge tone="blue" className="capitalize">
                              {cls.semester_name}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <BookOpen className="hidden sm:block h-4 w-4 text-emerald-700 shrink-0 mt-1" />
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2">
                    {cls.description || "Enrolled course"}
                  </p>

                  <div className="flex items-center gap-3 text-xs text-slate-600 pt-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-slate-400" />
                      {cls.assignment_count}{" "}
                      {cls.assignment_count === 1 ? "assignment" : "assignments"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70">
                  <Button variant="secondary" size="sm" onClick={() => setInspectTarget(cls)}>
                    <Eye className="h-3.5 w-3.5" />
                    Class Details
                  </Button>
                  <Link
                    to="/assignments"
                    className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-[#5B47C5] sm:text-emerald-700 hover:underline"
                  >
                    Assignments &rarr;
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <JoinClassDialog open={joinOpen} onClose={() => setJoinOpen(false)} />

      <ClassDetailsDialog
        cls={inspectTarget}
        isTeacher={false}
        onClose={() => setInspectTarget(null)}
      />
    </div>
  );
}

