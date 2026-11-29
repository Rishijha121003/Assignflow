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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            My Classes
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            View your enrolled classes, instructors, subjects, and class assignments.
          </p>
          <div className="h-[3px] w-9 rounded-full bg-[#3478F6] mt-2.5" />
        </div>
        <Button variant="primary" onClick={() => setJoinOpen(true)}>
          <Plus className="h-4 w-4" />
          Join Class
        </Button>
      </div>

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search enrolled classes or instructors..."
            aria-label="Search enrolled classes"
            className="h-10 w-full rounded-[10px] border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((cls) => (
            <Card key={cls.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">{cls.name}</h2>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {cls.teacher_name ? (
                        <Badge tone="emerald">
                          <UserCheck className="h-3 w-3 mr-1" />
                          {cls.teacher_name}
                        </Badge>
                      ) : null}
                      {cls.semester_name ? <Badge tone="blue">{cls.semester_name}</Badge> : null}
                    </div>
                  </div>
                  <BookOpen className="h-4 w-4 text-emerald-700 shrink-0 mt-1" />
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">
                  {cls.description || "Enrolled course"}
                </p>

                <div className="flex items-center gap-3 text-xs text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    {cls.assignment_count} assignments
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/70">
                <Button variant="secondary" size="sm" onClick={() => setInspectTarget(cls)}>
                  <Eye className="h-3.5 w-3.5" />
                  Class Details
                </Button>
                <Link
                  to="/assignments"
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Assignments &rarr;
                </Link>
              </div>
            </Card>
          ))}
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

