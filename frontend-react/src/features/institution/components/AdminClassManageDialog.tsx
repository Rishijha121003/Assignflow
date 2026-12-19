import { zodResolver } from "@hookform/resolvers/zod";
import {
  BookOpen,
  Check,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Badge, EmptyState, ErrorState, LoadingState } from "@/components/ui/StateFeedback";
import { ClassPolicyPanel } from "@/features/policies/components/ClassPolicyPanel";
import {
  useAssignOrReassignSubjectTeacher,
  useClassStudentsForAdmin,
  useClassSubjectsForAdmin,
  useClassTeacherAssignments,
  useCreateClassSubjectForAdmin,
  useDeleteClassSubjectForAdmin,
  useEnrollStudentForAdmin,
  useRemoveStudentForAdmin,
  useUnassignSubjectTeacher,
  useUnitTeachers,
  useUpdateClassSubjectForAdmin,
} from "../hooks/useInstitution";
import {
  enrollStudentSchema,
  unitSubjectSchema,
  type EnrollStudentFormValues,
  type UnitSubjectFormValues,
} from "../schemas/institutionSchemas";
import type {
  ClassSubjectTeacherResponse,
  InstitutionalClassResponse,
  StudentEnrollmentResponse,
  SubjectResponse,
} from "../types/institution";

interface AdminClassManageDialogProps {
  cls: InstitutionalClassResponse | null;
  unitId: number | null;
  onClose: () => void;
}

export function AdminClassManageDialog({ cls, unitId, onClose }: AdminClassManageDialogProps) {
  const classId = cls?.id ?? null;
  const open = cls !== null;
  const [activeTab, setActiveTab] = useState<"subjects" | "students" | "policy">("subjects");
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelNotice, setPanelNotice] = useState<string | null>(null);

  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [teacherSelections, setTeacherSelections] = useState<Record<number, string>>({});
  const lastPersistedTeachersRef = useRef<Record<number, string>>({});

  const [deleteSubjectTarget, setDeleteSubjectTarget] = useState<SubjectResponse | null>(null);
  const [unassignTarget, setUnassignTarget] = useState<ClassSubjectTeacherResponse | null>(null);
  const [removeStudentTarget, setRemoveStudentTarget] = useState<StudentEnrollmentResponse | null>(
    null
  );

  const subjectsQuery = useClassSubjectsForAdmin(classId, open);
  const assignmentsQuery = useClassTeacherAssignments(classId, open);
  const teachersQuery = useUnitTeachers(unitId, true, open && unitId !== null);
  const studentsQuery = useClassStudentsForAdmin(classId, open);

  const createSubjectMutation = useCreateClassSubjectForAdmin(classId);
  const updateSubjectMutation = useUpdateClassSubjectForAdmin(classId);
  const deleteSubjectMutation = useDeleteClassSubjectForAdmin(classId, unitId);
  const assignTeacherMutation = useAssignOrReassignSubjectTeacher(classId);
  const unassignTeacherMutation = useUnassignSubjectTeacher(classId);
  const enrollStudentMutation = useEnrollStudentForAdmin(classId, unitId);
  const removeStudentMutation = useRemoveStudentForAdmin(classId, unitId);

  const subjectForm = useForm<UnitSubjectFormValues>({
    resolver: zodResolver(unitSubjectSchema),
    defaultValues: { name: "" },
  });

  const enrollForm = useForm<EnrollStudentFormValues>({
    resolver: zodResolver(enrollStudentSchema),
    defaultValues: { mode: "email", email: "", student_id: "" },
  });

  const enrollMode = enrollForm.watch("mode");

  useEffect(() => {
    if (!open) {
      lastPersistedTeachersRef.current = {};
      setTeacherSelections({});
      return;
    }
    setActiveTab("subjects");
    setPanelError(null);
    setPanelNotice(null);
    setEditingSubjectId(null);
    setDeleteSubjectTarget(null);
    setUnassignTarget(null);
    setRemoveStudentTarget(null);
    subjectForm.reset({ name: "" });
    enrollForm.reset({ mode: "email", email: "", student_id: "" });
  }, [open, classId, subjectForm, enrollForm]);

  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);
  const assignments = useMemo(() => assignmentsQuery.data ?? [], [assignmentsQuery.data]);
  const activeTeachers = useMemo(() => teachersQuery.data ?? [], [teachersQuery.data]);
  const students = useMemo(() => studentsQuery.data ?? [], [studentsQuery.data]);

  const assignmentBySubject = useMemo(() => {
    const map = new Map<number, ClassSubjectTeacherResponse>();
    for (const a of assignments) {
      map.set(a.subject_id, a);
    }
    return map;
  }, [assignments]);

  useEffect(() => {
    if (!open) return;
    setTeacherSelections((prev) => {
      const next: Record<number, string> = {};
      const nextPersisted: Record<number, string> = {};
      for (const s of subjects) {
        const assigned = assignmentBySubject.get(s.id);
        const persistedVal = assigned ? String(assigned.teacher_id) : "";
        const prevPersisted = lastPersistedTeachersRef.current[s.id];
        nextPersisted[s.id] = persistedVal;

        if (!(s.id in prev) || prevPersisted !== persistedVal) {
          next[s.id] = persistedVal;
        } else {
          next[s.id] = prev[s.id];
        }
      }
      lastPersistedTeachersRef.current = nextPersisted;
      return next;
    });
  }, [open, subjects, assignmentBySubject]);

  const handleAddSubject = async (values: UnitSubjectFormValues) => {
    setPanelError(null);
    setPanelNotice(null);
    const clean = values.name.trim();
    if (subjects.some((s) => s.name.trim().toLowerCase() === clean.toLowerCase())) {
      setPanelError(`Subject "${clean}" already exists in this class.`);
      return;
    }
    try {
      await createSubjectMutation.mutateAsync({ name: clean });
      subjectForm.reset({ name: "" });
      setPanelNotice(`Added subject "${clean}".`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to add subject.");
    }
  };

  const handleSaveSubjectRename = async (subjectId: number) => {
    const clean = renameValue.trim();
    if (!clean) {
      setPanelError("Subject name cannot be empty.");
      return;
    }
    if (clean.length > 100) {
      setPanelError("Subject name must be at most 100 characters.");
      return;
    }
    if (
      subjects.some(
        (s) => s.id !== subjectId && s.name.trim().toLowerCase() === clean.toLowerCase()
      )
    ) {
      setPanelError(`Subject "${clean}" already exists in this class.`);
      return;
    }
    setPanelError(null);
    setPanelNotice(null);
    try {
      await updateSubjectMutation.mutateAsync({ subjectId, payload: { name: clean } });
      setEditingSubjectId(null);
      setPanelNotice(`Renamed subject to "${clean}".`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to rename subject.");
    }
  };

  const handleAssignTeacher = async (subject: SubjectResponse) => {
    const selectedTeacherId = Number(teacherSelections[subject.id] ?? "");
    if (!selectedTeacherId) {
      setPanelError("Select an active teacher before assigning.");
      return;
    }
    setPanelError(null);
    setPanelNotice(null);
    try {
      const res = await assignTeacherMutation.mutateAsync({
        subjectId: subject.id,
        payload: { teacher_id: selectedTeacherId },
      });
      setPanelNotice(`Assigned ${res.teacher_name || "teacher"} to ${subject.name}.`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to assign teacher.");
    }
  };

  const handleConfirmUnassign = async () => {
    if (!unassignTarget) return;
    setPanelError(null);
    setPanelNotice(null);
    try {
      await unassignTeacherMutation.mutateAsync(unassignTarget.subject_id);
      setUnassignTarget(null);
      setPanelNotice(`Unassigned teacher from ${unassignTarget.subject_name || "subject"}.`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to unassign teacher.");
    }
  };

  const handleConfirmDeleteSubject = async () => {
    if (!deleteSubjectTarget) return;
    setPanelError(null);
    setPanelNotice(null);
    try {
      await deleteSubjectMutation.mutateAsync(deleteSubjectTarget.id);
      setDeleteSubjectTarget(null);
      setPanelNotice(`Deleted subject "${deleteSubjectTarget.name}".`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to delete subject.");
    }
  };

  const handleEnrollStudent = async (values: EnrollStudentFormValues) => {
    setPanelError(null);
    setPanelNotice(null);
    try {
      const payload =
        values.mode === "email"
          ? { email: values.email?.trim().toLowerCase() }
          : { student_id: Number(values.student_id) };
      const enrolled = await enrollStudentMutation.mutateAsync(payload);
      enrollForm.reset({ mode: values.mode, email: "", student_id: "" });
      setPanelNotice(`Enrolled ${enrolled.full_name} (${enrolled.email}).`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to enroll student.");
    }
  };

  const handleConfirmRemoveStudent = async () => {
    if (!removeStudentTarget) return;
    setPanelError(null);
    setPanelNotice(null);
    try {
      await removeStudentMutation.mutateAsync(removeStudentTarget.id);
      setRemoveStudentTarget(null);
      setPanelNotice(`Removed ${removeStudentTarget.full_name} from class.`);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to remove student.");
    }
  };

  if (!cls) return null;

  const anyNestedDialogOpen = Boolean(
    deleteSubjectTarget || unassignTarget || removeStudentTarget
  );

  return (
    <>
      <Dialog
        open={open}
        onClose={() => {
          if (!anyNestedDialogOpen) onClose();
        }}
        dismissible={!anyNestedDialogOpen}
        title={`Manage Class — ${cls.name}`}
        description={`Join Code: ${cls.join_code}${cls.semester_name ? ` · ${cls.semester_name}` : ""}`}
        className="max-w-3xl"
      >
        <div className="space-y-4">
          <div
            className="flex flex-wrap items-center gap-1.5 rounded-full bg-[#EEF1F8] p-1 w-fit max-w-full"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "subjects"}
              onClick={() => {
                setPanelError(null);
                setPanelNotice(null);
                setActiveTab("subjects");
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "subjects"
                  ? "bg-[#5B52E5] text-white shadow-xs"
                  : "text-[#5C6278] hover:text-[#181A33]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Subjects &amp; Teachers ({subjects.length})
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "students"}
              onClick={() => {
                setPanelError(null);
                setPanelNotice(null);
                setActiveTab("students");
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "students"
                  ? "bg-[#5B52E5] text-white shadow-xs"
                  : "text-[#5C6278] hover:text-[#181A33]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Enrolled Students ({students.length})
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "policy"}
              onClick={() => {
                setPanelError(null);
                setPanelNotice(null);
                setActiveTab("policy");
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "policy"
                  ? "bg-[#5B52E5] text-white shadow-xs"
                  : "text-[#5C6278] hover:text-[#181A33]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Submission Policy
            </button>
          </div>

          {panelError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {panelError}
            </div>
          ) : null}

          {panelNotice ? (
            <div
              role="status"
              className="rounded-[12px] border border-[#116530]/20 bg-[#E0F7E6] px-3.5 py-2.5 text-xs font-medium text-[#116530]"
            >
              {panelNotice}
            </div>
          ) : null}

          {activeTab === "subjects" ? (
            <div className="space-y-4">
              <form
                onSubmit={(e) => void subjectForm.handleSubmit(handleAddSubject)(e)}
                className="flex flex-col sm:flex-row sm:items-start gap-2.5 rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5"
                noValidate
              >
                <div className="flex-1">
                  <Input
                    label="New Subject"
                    placeholder="e.g. Compiler Design"
                    error={subjectForm.formState.errors.name?.message}
                    {...subjectForm.register("name")}
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={createSubjectMutation.isPending}
                  className="sm:mt-6"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {createSubjectMutation.isPending ? "Adding..." : "Add Subject"}
                </Button>
              </form>

              {subjectsQuery.isLoading || assignmentsQuery.isLoading || teachersQuery.isLoading ? (
                <LoadingState message="Loading subjects and teacher assignments..." />
              ) : subjectsQuery.isError ? (
                <ErrorState
                  message={subjectsQuery.error.message}
                  onRetry={() => void subjectsQuery.refetch()}
                />
              ) : assignmentsQuery.isError ? (
                <ErrorState
                  message={assignmentsQuery.error.message}
                  onRetry={() => void assignmentsQuery.refetch()}
                />
              ) : teachersQuery.isError ? (
                <ErrorState
                  message={teachersQuery.error.message}
                  onRetry={() => void teachersQuery.refetch()}
                />
              ) : subjects.length === 0 ? (
                <EmptyState
                  title="No subjects in this class"
                  description="Add a subject above, then assign one active teacher to it."
                />
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-[#5C6278]">
                      Each Class + Subject has at most one responsible Teacher. Reassigning replaces
                      the current teacher immediately.
                    </p>
                    <span className="font-mono text-[11px] font-medium bg-[#E0F7E6] text-[#116530] px-2 py-0.5 rounded-full">
                      1 Subject = 1 Teacher
                    </span>
                  </div>
                  {subjects.map((sub) => {
                    const current = assignmentBySubject.get(sub.id) ?? null;
                    const draftTeacherId = teacherSelections[sub.id] ?? "";
                    const isSameTeacher =
                      current !== null && Number(draftTeacherId) === current.teacher_id;
                    const isAssignedTeacherInactive =
                      current !== null &&
                      !activeTeachers.some((t) => t.id === current.teacher_id);
                    const isRenaming = editingSubjectId === sub.id;

                    return (
                      <div
                        key={sub.id}
                        className="rounded-[14px] border border-[#E4E8F2] bg-white p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isRenaming ? (
                            <div className="flex flex-wrap items-center gap-2 flex-1">
                              <input
                                type="text"
                                maxLength={100}
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void handleSaveSubjectRename(sub.id);
                                  } else if (e.key === "Escape") {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setEditingSubjectId(null);
                                  }
                                }}
                                aria-label="Rename subject"
                                className="h-9 flex-1 min-w-[160px] rounded-[10px] border border-[#E4E8F2] px-2.5 text-sm text-[#181A33] outline-none focus:border-[#5B52E5]"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={updateSubjectMutation.isPending}
                                onClick={() => void handleSaveSubjectRename(sub.id)}
                              >
                                <Check className="h-3.5 w-3.5" />
                                Save
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingSubjectId(null)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-[#181A33]">
                                {sub.name}
                              </span>
                              {current ? (
                                <Badge tone={isAssignedTeacherInactive ? "amber" : "mint"}>
                                  Teacher: {current.teacher_name || `#${current.teacher_id}`}
                                  {isAssignedTeacherInactive ? " (Inactive)" : ""}
                                </Badge>
                              ) : (
                                <Badge tone="amber">Unassigned</Badge>
                              )}
                            </div>
                          )}

                          {!isRenaming ? (
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Rename ${sub.name}`}
                                onClick={() => {
                                  setEditingSubjectId(sub.id);
                                  setRenameValue(sub.name);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Delete ${sub.name}`}
                                onClick={() => setDeleteSubjectTarget(sub)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <select
                            aria-label={`Responsible teacher for ${sub.name}`}
                            value={draftTeacherId}
                            onChange={(e) =>
                              setTeacherSelections((prev) => ({
                                ...prev,
                                [sub.id]: e.target.value,
                              }))
                            }
                            className="h-10 flex-1 rounded-[12px] border border-[#E4E8F2] bg-[#F4F6FB]/70 px-3 text-sm text-[#181A33] outline-none focus:bg-white focus:border-[#5B52E5]"
                          >
                            <option value="">
                              {activeTeachers.length === 0
                                ? "No active teachers available"
                                : "Select an active teacher..."}
                            </option>
                            {isAssignedTeacherInactive && current ? (
                              <option value={String(current.teacher_id)} disabled>
                                {current.teacher_name || `Teacher #${current.teacher_id}`}
                                {current.teacher_email ? ` (${current.teacher_email})` : ""} —
                                Inactive (Assigned)
                              </option>
                            ) : null}
                            {activeTeachers.map((t) => (
                              <option key={t.id} value={String(t.id)}>
                                {t.full_name} ({t.email})
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={
                                assignTeacherMutation.isPending ||
                                !draftTeacherId ||
                                isSameTeacher
                              }
                              onClick={() => void handleAssignTeacher(sub)}
                            >
                              {current ? "Reassign" : "Assign"}
                            </Button>

                            {current ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={unassignTeacherMutation.isPending}
                                onClick={() => setUnassignTarget(current)}
                              >
                                Unassign
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === "students" ? (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[#E4E8F2] bg-[#E1F2FE]/40 px-3.5 py-2.5 text-xs text-[#181A33]">
                Students can self-enroll with join code{" "}
                <code className="font-mono font-bold text-[#5B52E5]">{cls.join_code}</code> or be
                enrolled directly by their account email or numeric ID below.
              </div>

              <form
                onSubmit={(e) => void enrollForm.handleSubmit(handleEnrollStudent)(e)}
                className="rounded-[14px] border border-[#E4E8F2] bg-[#F4F6FB] p-3.5 space-y-3"
                noValidate
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#181A33]">Enroll Student</span>
                  <div className="inline-flex rounded-full border border-[#E4E8F2] bg-white p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => enrollForm.setValue("mode", "email")}
                      className={`rounded-full px-3 py-1 font-semibold cursor-pointer ${
                        enrollMode === "email"
                          ? "bg-[#5B52E5] text-white"
                          : "text-[#5C6278] hover:text-[#181A33]"
                      }`}
                    >
                      By Email
                    </button>
                    <button
                      type="button"
                      onClick={() => enrollForm.setValue("mode", "student_id")}
                      className={`rounded-full px-3 py-1 font-semibold cursor-pointer ${
                        enrollMode === "student_id"
                          ? "bg-[#5B52E5] text-white"
                          : "text-[#5C6278] hover:text-[#181A33]"
                      }`}
                    >
                      By Student ID
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
                  <div className="flex-1">
                    {enrollMode === "email" ? (
                      <Input
                        label="Student Email"
                        type="email"
                        placeholder="student@college.edu"
                        error={enrollForm.formState.errors.email?.message}
                        {...enrollForm.register("email")}
                      />
                    ) : (
                      <Input
                        label="Student User ID"
                        type="number"
                        min={1}
                        placeholder="e.g. 42"
                        error={enrollForm.formState.errors.student_id?.message}
                        {...enrollForm.register("student_id")}
                      />
                    )}
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={enrollStudentMutation.isPending}
                    className="sm:mt-6"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {enrollStudentMutation.isPending ? "Enrolling..." : "Enroll Student"}
                  </Button>
                </div>
              </form>

              {studentsQuery.isLoading ? (
                <LoadingState message="Loading enrolled students..." />
              ) : studentsQuery.isError ? (
                <ErrorState
                  message={studentsQuery.error.message}
                  onRetry={() => void studentsQuery.refetch()}
                />
              ) : students.length === 0 ? (
                <EmptyState
                  title="No students enrolled yet"
                  description="Enroll an active student above or share the class join code."
                />
              ) : (
                <div className="divide-y divide-[#E4E8F2] rounded-[14px] border border-[#E4E8F2] bg-white max-h-72 overflow-y-auto">
                  {students.map((st) => (
                    <div
                      key={st.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#181A33] truncate">
                          {st.full_name}{" "}
                          <span className="font-mono font-normal text-[#5C6278]">#{st.id}</span>
                        </p>
                        <p className="text-[#5C6278] truncate">
                          {st.email} · Joined {new Date(st.enrolled_at).toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${st.full_name}`}
                        onClick={() => setRemoveStudentTarget(st)}
                      >
                        <UserMinus className="h-3.5 w-3.5 text-red-600" />
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-[#5C6278]">
                Institutional class submission policy applies authoritatively to all assignments
                under {cls.name}.
              </p>
              <ClassPolicyPanel
                classId={cls.id}
                isTeacher
                isInstitutional={false}
                canEdit
              />
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteSubjectTarget)}
        onClose={() => {
          if (!deleteSubjectMutation.isPending) setDeleteSubjectTarget(null);
        }}
        dismissible={!deleteSubjectMutation.isPending}
        title="Delete Subject"
        description={
          deleteSubjectTarget
            ? `Delete "${deleteSubjectTarget.name}" from ${cls.name}? Its teacher assignment will also be removed.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={deleteSubjectMutation.isPending}
            onClick={() => setDeleteSubjectTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={deleteSubjectMutation.isPending}
            onClick={() => void handleConfirmDeleteSubject()}
          >
            {deleteSubjectMutation.isPending ? "Deleting..." : "Confirm Delete"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(unassignTarget)}
        onClose={() => {
          if (!unassignTeacherMutation.isPending) setUnassignTarget(null);
        }}
        dismissible={!unassignTeacherMutation.isPending}
        title="Unassign Responsible Teacher"
        description={
          unassignTarget
            ? `Remove ${unassignTarget.teacher_name || "the assigned teacher"} from ${unassignTarget.subject_name || "this subject"}? That teacher will immediately lose access to manage this subject.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={unassignTeacherMutation.isPending}
            onClick={() => setUnassignTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={unassignTeacherMutation.isPending}
            onClick={() => void handleConfirmUnassign()}
          >
            {unassignTeacherMutation.isPending ? "Removing..." : "Confirm Unassign"}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(removeStudentTarget)}
        onClose={() => {
          if (!removeStudentMutation.isPending) setRemoveStudentTarget(null);
        }}
        dismissible={!removeStudentMutation.isPending}
        title="Remove Student Enrollment"
        description={
          removeStudentTarget
            ? `Remove ${removeStudentTarget.full_name} (${removeStudentTarget.email}) from ${cls.name}?`
            : undefined
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={removeStudentMutation.isPending}
            onClick={() => setRemoveStudentTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={removeStudentMutation.isPending}
            onClick={() => void handleConfirmRemoveStudent()}
          >
            {removeStudentMutation.isPending ? "Removing..." : "Confirm Remove"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
