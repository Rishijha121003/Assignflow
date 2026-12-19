import { BookOpen, Check, Copy, FileText, Plus, Users } from "lucide-react";
import { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { AuthContext } from "@/features/auth/useAuth";
import { ClassPolicyPanel } from "@/features/policies/components/ClassPolicyPanel";
import { ApiError } from "@/lib/api/client";
import {
  useClassAssignments,
  useClassStudents,
  useClassSubjects,
  useCreateClassSubject,
} from "../hooks/useClasses";
import {
  canTeacherManageClass,
  isInstitutionalClass,
  type ClassResponse,
} from "../types/class";

interface ClassDetailsDialogProps {
  cls: ClassResponse | null;
  isTeacher: boolean;
  onClose: () => void;
}

function getAccessErrorMessage(err: Error): string {
  if (err instanceof ApiError && err.status === 403) {
    return "Access restricted: You are not assigned to this class or its subjects.";
  }
  return err.message;
}

export function ClassDetailsDialog({ cls, isTeacher, onClose }: ClassDetailsDialogProps) {
  const auth = useContext(AuthContext);
  const currentUserId = auth?.user?.id;
  const institutional = isInstitutionalClass(cls);
  const canManageLegacy = isTeacher && !institutional && canTeacherManageClass(cls, currentUserId);

  const classId = cls?.id ?? null;
  const studentsQuery = useClassStudents(classId, Boolean(cls) && isTeacher);
  const subjectsQuery = useClassSubjects(classId, Boolean(cls));
  const assignmentsQuery = useClassAssignments(classId, Boolean(cls));
  const addSubjectMutation = useCreateClassSubject(classId);

  const [subjectName, setSubjectName] = useState("");
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSubjectName("");
    setSubjectError(null);
    setCopied(false);
  }, [classId]);

  if (!cls) return null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(cls.join_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageLegacy) return;
    setSubjectError(null);
    const trimmed = subjectName.trim();
    if (!trimmed) {
      setSubjectError("Subject name cannot be empty.");
      return;
    }
    try {
      await addSubjectMutation.mutateAsync(trimmed);
      setSubjectName("");
    } catch (err) {
      setSubjectError(err instanceof Error ? err.message : "Failed to add subject.");
    }
  };

  return (
    <Dialog
      open={Boolean(cls)}
      onClose={onClose}
      title={cls.name}
      description={cls.description || "Class overview, subjects, and coursework."}
      className="max-w-3xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6278]">
            {institutional && isTeacher ? (
              <Badge tone="lavender">Institution Managed</Badge>
            ) : null}
            {cls.semester_name ? <Badge tone="blue">{cls.semester_name}</Badge> : null}
            {!isTeacher && cls.teacher_name ? (
              <Badge tone="mint">Instructor: {cls.teacher_name}</Badge>
            ) : null}
            <span>{cls.student_count} students</span>
            <span>&middot;</span>
            <span>{cls.assignment_count} assignments</span>
          </div>

          {isTeacher ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#5C6278]">Invite Code:</span>
              <code className="rounded-full border border-[#E4E8F2] bg-[#E0F7E6] px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wider text-[#116530]">
                {cls.join_code}
              </code>
              <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopyCode()}>
                {copied ? <Check className="h-3.5 w-3.5 text-[#116530]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-700" />
            {institutional && isTeacher ? "Assigned Subjects" : "Subjects"} ({subjectsQuery.data?.length ?? 0})
          </h3>
          {subjectsQuery.isLoading ? (
            <LoadingState message="Loading subjects..." />
          ) : subjectsQuery.isError ? (
            <ErrorState
              message={getAccessErrorMessage(subjectsQuery.error)}
              onRetry={() => void subjectsQuery.refetch()}
            />
          ) : !subjectsQuery.data?.length ? (
            <p className="text-xs text-slate-500">
              {institutional && isTeacher
                ? "No subjects are currently assigned to you in this class."
                : "No subjects added to this class yet."}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {subjectsQuery.data.map((sub) => (
                <Badge key={sub.id} tone="neutral">
                  {sub.name}
                </Badge>
              ))}
            </div>
          )}

          {canManageLegacy ? (
            <form onSubmit={(e) => void handleAddSubject(e)} className="flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-1">
              <input
                type="text"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Add subject (e.g. Compiler Design)..."
                aria-label="New subject name"
                className="h-11 sm:h-9 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
              />
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={addSubjectMutation.isPending}
                className="w-full sm:w-auto"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Subject
              </Button>
              {subjectError ? <p className="w-full text-xs text-red-600">{subjectError}</p> : null}
            </form>
          ) : null}
        </div>

        {isTeacher ? (
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-700" />
              Enrolled Students ({studentsQuery.data?.length ?? 0})
            </h3>
            {studentsQuery.isLoading ? (
              <LoadingState message="Loading enrolled students..." />
            ) : studentsQuery.isError ? (
              <ErrorState
                message={getAccessErrorMessage(studentsQuery.error)}
                onRetry={() => void studentsQuery.refetch()}
              />
            ) : !studentsQuery.data?.length ? (
              <EmptyState
                title="No students enrolled yet"
                description={`Share invite code ${cls.join_code} with your students to join this class.`}
              />
            ) : (
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-200/70 bg-white/80">
                {studentsQuery.data.map((st) => (
                  <div
                    key={st.id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                        {st.full_name}
                      </p>
                      <p className="text-slate-500 break-words [overflow-wrap:anywhere]">
                        {st.email}
                      </p>
                    </div>
                    <span className="text-slate-400 shrink-0">
                      Joined {new Date(st.enrolled_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-700" />
              Class Assignments ({assignmentsQuery.data?.length ?? 0})
            </h3>
            <Link
              to={`/assignments?class_id=${cls.id}`}
              className="inline-flex min-h-11 sm:min-h-0 items-center text-xs font-semibold text-emerald-700 hover:underline"
            >
              Open Assignments &rarr;
            </Link>
          </div>
          {assignmentsQuery.isLoading ? (
            <LoadingState message="Loading class assignments..." />
          ) : assignmentsQuery.isError ? (
            <ErrorState
              message={getAccessErrorMessage(assignmentsQuery.error)}
              onRetry={() => void assignmentsQuery.refetch()}
            />
          ) : !assignmentsQuery.data?.length ? (
            <p className="text-xs text-slate-500">No assignments published in this class yet.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-200/70 bg-white/80">
              {assignmentsQuery.data.map((a) => (
                <div
                  key={a.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                      {a.title}
                    </p>
                    <p className="text-slate-500">
                      {a.subject} &middot; Due {new Date(a.due_date).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge tone={a.status === "active" ? "emerald" : "neutral"} className="capitalize shrink-0">
                    {a.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <ClassPolicyPanel
          classId={cls.id}
          isTeacher={isTeacher}
          isInstitutional={institutional}
          canEdit={canManageLegacy}
        />
      </div>
    </Dialog>
  );
}

