import { BookOpen, ChevronRight, Eye, FileText, Plus, Search, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { ClassDetailsDialog } from "../components/ClassDetailsDialog";
import { JoinClassDialog } from "../components/JoinClassDialog";
import { useClassesList } from "../hooks/useClasses";
import type { ClassResponse } from "../types/class";

const CLASS_PASTELS = [
  "bg-[#EAE8FE]/60 border-[#E4E8F2]",
  "bg-[#E1F2FE]/60 border-[#E4E8F2]",
  "bg-[#E0F7E6]/60 border-[#E4E8F2]",
  "bg-[#FCE9DC]/60 border-[#E4E8F2]",
] as const;

const ICON_PASTELS = [
  "bg-white text-[#5B52E5]",
  "bg-white text-[#4A80E8]",
  "bg-white text-[#116530]",
  "bg-white text-[#E9782D]",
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
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
            My Enrolled Classes
          </h1>
          <p className="text-sm text-[#5C6278] mt-0.5">
            {classes.length} enrolled {classes.length === 1 ? "class" : "classes"} · courses,
            instructors, and coursework
          </p>
        </div>
        <Button variant="primary" onClick={() => setJoinOpen(true)} className="shrink-0">
          <Plus className="h-4 w-4" />
          Join Class
        </Button>
      </div>

      <Card className="p-3.5 sm:p-4">
        <div className="relative sm:max-w-md">
          <Search className="h-4 w-4 text-[#5C6278] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search enrolled classes or instructors..."
            aria-label="Search enrolled classes"
            className="h-10 w-full rounded-full border border-[#E4E8F2] bg-[#F4F6FB] pl-9 pr-3.5 text-sm text-[#181A33] placeholder:text-[#5C6278]/70 outline-none focus:bg-white focus:border-[#5B52E5]"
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
          {filtered.map((cls, idx) => {
            const cardTone = CLASS_PASTELS[idx % CLASS_PASTELS.length];
            const iconTone = ICON_PASTELS[idx % ICON_PASTELS.length];
            return (
              <div
                key={cls.id}
                className={`rounded-[18px] border p-5 flex flex-col justify-between gap-4 hover:-translate-y-0.5 hover:shadow-sm transition-all ${cardTone}`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] border border-[#E4E8F2] ${iconTone}`}
                      >
                        <BookOpen className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="font-display text-[17px] font-semibold text-[#181A33] break-words [overflow-wrap:anywhere]">
                          {cls.name}
                        </h2>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {cls.teacher_name ? (
                            <Badge tone="mint">
                              <UserCheck className="h-3 w-3 mr-1" />
                              {cls.teacher_name}
                            </Badge>
                          ) : null}
                          {cls.semester_name ? (
                            <Badge tone="lavender">{cls.semester_name}</Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#5C6278] line-clamp-2">
                    {cls.description || "Enrolled academic course"}
                  </p>

                  <div className="flex items-center gap-3 text-xs font-medium text-[#181A33] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-[#5B52E5]" />
                      {cls.assignment_count}{" "}
                      {cls.assignment_count === 1 ? "assignment" : "assignments"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E4E8F2]/80">
                  <Button variant="secondary" size="sm" onClick={() => setInspectTarget(cls)}>
                    <Eye className="h-3.5 w-3.5" />
                    Class Details
                  </Button>
                  <Link
                    to="/assignments"
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#5B52E5] hover:underline"
                  >
                    Assignments
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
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
