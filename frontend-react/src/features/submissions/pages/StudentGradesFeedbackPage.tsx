import { Award, CheckCircle2, EyeOff, FileText, MessageSquareText } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { useAuth } from "@/features/auth/useAuth";
import { SubmissionInspectDialog } from "../components/SubmissionInspectDialog";
import { useGlobalSubmissions } from "../hooks/useSubmissions";
import type { GlobalSubmissionItem } from "../types/submission";

export function StudentGradesFeedbackPage() {
  const { user } = useAuth();
  const submissionsQuery = useGlobalSubmissions(true, user?.id);
  const [inspectTarget, setInspectTarget] = useState<GlobalSubmissionItem | null>(null);

  const submissions = useMemo(() => submissionsQuery.data ?? [], [submissionsQuery.data]);

  // Strictly show ONLY instructor-released grades — draft grades are never rendered.
  const releasedItems = useMemo(
    () =>
      submissions
        .filter((s) => s.status === "released")
        .sort(
          (a, b) =>
            new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()
        ),
    [submissions]
  );

  const awaitingReleaseCount = submissions.length - releasedItems.length;
  const latestReleased = releasedItems.find((s) => s.grade !== null) ?? null;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div>
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.3px] text-[#181A33]">
          Grades &amp; Feedback
        </h1>
        <p className="text-sm text-[#5C6278] mt-0.5">
          Only instructor-released grades and comments are visible here.
        </p>
      </div>

      {/* Stitch 3-Card Pastel Summary Banner */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Grades Summary">
        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#E0F7E6] p-5 flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-[#5C6278]">Released Grades</span>
            <p className="font-display text-[30px] leading-[36px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {releasedItems.length}
            </p>
            <span className="text-xs font-medium text-[#116530]">Published by instructors</span>
          </div>
          <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-white text-[#116530]">
            <CheckCircle2 className="h-6 w-6" />
          </span>
        </div>

        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#FCE9DC] p-5 flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-[#5C6278]">Awaiting Release</span>
            <p className="font-display text-[30px] leading-[36px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {awaitingReleaseCount}
            </p>
            <span className="text-xs font-medium text-[#9A3D08]">Hidden until published</span>
          </div>
          <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-white text-[#E9782D]">
            <EyeOff className="h-6 w-6" />
          </span>
        </div>

        <div className="rounded-[18px] border border-[#E4E8F2] bg-[#EAE8FE] p-5 flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-[#5C6278]">Latest Released Score</span>
            <p className="font-display text-[30px] leading-[36px] font-bold text-[#181A33] tabular-nums mt-0.5">
              {latestReleased && latestReleased.grade !== null
                ? `${latestReleased.grade}/${latestReleased.max_marks}`
                : "—"}
            </p>
            <span className="text-xs font-medium text-[#5B52E5] truncate block max-w-[180px]">
              {latestReleased ? latestReleased.assignment_title : "No scores released yet"}
            </span>
          </div>
          <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-white text-[#5B52E5]">
            <Award className="h-6 w-6" />
          </span>
        </div>
      </section>

      {submissionsQuery.isLoading ? (
        <Card>
          <CardContent className="py-12">
            <LoadingState message="Loading released grades..." />
          </CardContent>
        </Card>
      ) : submissionsQuery.isError ? (
        <Card>
          <CardContent className="py-10">
            <ErrorState
              message={submissionsQuery.error.message}
              onRetry={() => void submissionsQuery.refetch()}
            />
          </CardContent>
        </Card>
      ) : releasedItems.length === 0 ? (
        <Card>
          <CardContent className="py-12">
            <EmptyState
              title="No released grades yet"
              description={
                awaitingReleaseCount > 0
                  ? `${awaitingReleaseCount} submitted assignment${awaitingReleaseCount === 1 ? " is" : "s are"} currently awaiting instructor review and release.`
                  : "Once your teachers grade and release an assignment, your score and feedback will appear here."
              }
              icon={<Award className="h-6 w-6" />}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {releasedItems.map((item) => {
            const pct =
              item.grade !== null && item.max_marks > 0
                ? Math.round((item.grade / item.max_marks) * 100)
                : null;
            return (
              <Card key={item.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-medium bg-[#EAE8FE] text-[#5B52E5] px-2.5 py-0.5 rounded-full">
                        {item.class_name}
                      </span>
                      <Badge tone="mint">Released</Badge>
                    </div>
                    <h2 className="font-display text-[17px] font-semibold text-[#181A33] mt-1.5">
                      {item.assignment_title}
                    </h2>
                    <p className="text-xs text-[#5C6278] mt-0.5">
                      Submitted {new Date(item.submitted_at).toLocaleDateString()} · Attempt #
                      {item.attempt_number}
                    </p>
                  </div>

                  <div className="rounded-[14px] bg-[#E0F7E6] border border-[#E4E8F2] px-4 py-2 text-right shrink-0">
                    <span className="block font-display text-xl font-bold text-[#116530] tabular-nums">
                      {item.grade !== null ? `${item.grade} / ${item.max_marks}` : "Released"}
                    </span>
                    {pct !== null ? (
                      <span className="font-mono text-[11px] font-medium text-[#116530]/85 tabular-nums">
                        {pct}%
                      </span>
                    ) : null}
                  </div>
                </div>

                {item.feedback ? (
                  <div className="rounded-[12px] bg-[#F4F6FB] border border-[#E4E8F2] p-3.5 flex items-start gap-2.5">
                    <MessageSquareText className="h-4 w-4 text-[#5B52E5] shrink-0 mt-0.5" />
                    <p className="text-sm text-[#181A33] leading-relaxed">{item.feedback}</p>
                  </div>
                ) : (
                  <p className="text-xs text-[#5C6278] italic">
                    No written feedback provided for this release.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4E8F2]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#5C6278]">
                    <FileText className="h-3.5 w-3.5" />
                    {item.file_name}
                  </span>
                  <Button variant="soft" size="sm" onClick={() => setInspectTarget(item)}>
                    View Submission &amp; History
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <SubmissionInspectDialog
        item={inspectTarget}
        isTeacher={false}
        onClose={() => setInspectTarget(null)}
      />
    </div>
  );
}
