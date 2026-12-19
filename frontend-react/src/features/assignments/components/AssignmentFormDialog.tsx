import { zodResolver } from "@hookform/resolvers/zod";
import { Lock, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Badge, ErrorState } from "@/components/ui/StateFeedback";
import type { ClassSubjectTeacherResponse } from "@/features/institution/types/institution";
import { useClassPolicy } from "@/features/policies/hooks/usePolicies";
import { DEFAULT_CLASS_POLICY } from "@/features/policies/types/policy";
import { ApiError } from "@/lib/api/client";
import { useCreateAssignment, useUpdateAssignment } from "../hooks/useAssignments";
import {
  assignmentFormSchema,
  validateQuestionPdfFile,
  type AssignmentFormValues,
} from "../schemas/assignmentSchemas";
import { formatAssignmentApiError } from "../services/assignmentsApi";
import type { AssignmentResponse, ClassOption } from "../types/assignment";

interface AssignmentFormDialogProps {
  open: boolean;
  onClose: () => void;
  classes: ClassOption[];
  teachingAssignments?: ClassSubjectTeacherResponse[];
  isInstitutionalTeacher?: boolean;
  defaultClassId?: string;
  defaultSubjectId?: string;
  editingAssignment: AssignmentResponse | null;
}

function isInstitutionalClassOption(cls: ClassOption | null | undefined): boolean {
  if (!cls) return false;
  return (
    (cls.academic_unit_id !== null && cls.academic_unit_id !== undefined) ||
    cls.teacher_id === null
  );
}

function formatResubmissionPolicyLabel(policy?: string | null): string {
  if (policy === "until_due") return "Until Due Date";
  if (policy === "disallowed") return "Disallowed";
  if (policy === "approval_only") return "Teacher Approval Only";
  return policy ? policy.replace(/_/g, " ") : "Teacher Approval Only";
}

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function AssignmentFormDialog({
  open,
  onClose,
  classes,
  teachingAssignments = [],
  isInstitutionalTeacher = false,
  defaultClassId,
  defaultSubjectId,
  editingAssignment,
}: AssignmentFormDialogProps) {
  const createMutation = useCreateAssignment();
  const updateMutation = useUpdateAssignment();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(editingAssignment);
  const isEditingLegacyStandalone = Boolean(editingAssignment && editingAssignment.class_id === null);
  const hasSubmissionsLocked = Boolean(editingAssignment && editingAssignment.submission_count > 0);
  const allowStandaloneOption = !isInstitutionalTeacher || isEditingLegacyStandalone;

  const eligibleClasses = useMemo(() => {
    const byId = new Map<number, ClassOption>();
    for (const cls of classes) {
      byId.set(cls.id, cls);
    }
    for (const cst of teachingAssignments) {
      if (!byId.has(cst.class_id)) {
        byId.set(cst.class_id, {
          id: cst.class_id,
          name: cst.class_name ?? `Class #${cst.class_id}`,
          description: null,
          join_code: "",
          teacher_id: null,
          teacher_name: null,
          semester_id: null,
          academic_unit_id: 1,
          student_count: 0,
          assignment_count: 0,
        });
      }
    }
    return Array.from(byId.values());
  }, [classes, teachingAssignments]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<z.input<typeof assignmentFormSchema>, unknown, AssignmentFormValues>({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: {
      title: "",
      subject: "",
      subject_id: "",
      description: "",
      due_date: toDatetimeLocalValue(),
      status: "active",
      class_id: "",
      assignment_type: "Assignment",
      max_marks: 100,
      unit: 1,
      allow_late: true,
      grace_period_minutes: 0,
      late_penalty_percent: 0,
      resubmission_policy: "approval_only",
    },
  });

  const selectedClassIdRaw = watch("class_id") ?? "";
  const selectedSubjectIdRaw = watch("subject_id") ?? "";
  const selectedClassNum = selectedClassIdRaw ? Number(selectedClassIdRaw) : null;

  const selectedClass = useMemo(
    () =>
      selectedClassNum !== null
        ? eligibleClasses.find((c) => c.id === selectedClassNum) ?? null
        : null,
    [eligibleClasses, selectedClassNum]
  );

  const cstSubjectsForClass = useMemo(() => {
    if (selectedClassNum === null) return [];
    const seen = new Set<number>();
    const items: ClassSubjectTeacherResponse[] = [];
    for (const item of teachingAssignments) {
      if (item.class_id === selectedClassNum && !seen.has(item.subject_id)) {
        seen.add(item.subject_id);
        items.push(item);
      }
    }
    return items;
  }, [teachingAssignments, selectedClassNum]);

  const isSelectedClassLegacyOwned = Boolean(
    selectedClass && !isInstitutionalClassOption(selectedClass) && cstSubjectsForClass.length === 0
  );
  const useCstSubjectSelect = Boolean(
    selectedClassNum !== null &&
      !isEditingLegacyStandalone &&
      (isInstitutionalClassOption(selectedClass) ||
        cstSubjectsForClass.length > 0 ||
        (isInstitutionalTeacher && !isSelectedClassLegacyOwned))
  );
  const isInstitutionalPolicyManaged = Boolean(
    selectedClassNum !== null &&
      !isEditingLegacyStandalone &&
      (isInstitutionalClassOption(selectedClass) ||
        (isInstitutionalTeacher && !isSelectedClassLegacyOwned))
  );
  const classPolicyQuery = useClassPolicy(selectedClassNum, open && isInstitutionalPolicyManaged);
  const resolvedInstitutionalPolicy = classPolicyQuery.data ?? DEFAULT_CLASS_POLICY;

  const editingSubjectPreservedOption = useMemo(() => {
    if (
      !editingAssignment ||
      editingAssignment.class_id === null ||
      editingAssignment.subject_id === null ||
      selectedClassNum !== editingAssignment.class_id
    ) {
      return null;
    }
    const alreadyPresent = cstSubjectsForClass.some(
      (item) => item.subject_id === editingAssignment.subject_id
    );
    if (alreadyPresent) return null;
    return {
      subject_id: editingAssignment.subject_id,
      subject_name: editingAssignment.subject,
    };
  }, [editingAssignment, selectedClassNum, cstSubjectsForClass]);

  const isAuthorizedEditingPair = useMemo(() => {
    if (!editingAssignment || editingAssignment.class_id === null || !useCstSubjectSelect) {
      return true;
    }
    if (editingAssignment.subject_id === null) return false;
    return teachingAssignments.some(
      (t) =>
        t.class_id === editingAssignment.class_id &&
        t.subject_id === editingAssignment.subject_id
    );
  }, [editingAssignment, useCstSubjectSelect, teachingAssignments]);

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setFileError(null);
    setServerError(null);
    if (editingAssignment) {
      reset({
        title: editingAssignment.title,
        subject: editingAssignment.subject,
        subject_id: editingAssignment.subject_id ? String(editingAssignment.subject_id) : "",
        description: editingAssignment.description ?? "",
        due_date: toDatetimeLocalValue(editingAssignment.due_date),
        status:
          editingAssignment.status === "draft" || editingAssignment.status === "closed"
            ? editingAssignment.status
            : "active",
        class_id: editingAssignment.class_id ? String(editingAssignment.class_id) : "",
        assignment_type:
          editingAssignment.assignment_type === "Test" ||
          editingAssignment.assignment_type === "Quiz" ||
          editingAssignment.assignment_type === "Lab" ||
          editingAssignment.assignment_type === "Project"
            ? editingAssignment.assignment_type
            : "Assignment",
        max_marks: editingAssignment.max_marks ?? 100,
        unit: editingAssignment.unit ?? 1,
        allow_late: editingAssignment.allow_late ?? true,
        grace_period_minutes: editingAssignment.grace_period_minutes ?? 0,
        late_penalty_percent: editingAssignment.late_penalty_percent ?? 0,
        resubmission_policy:
          editingAssignment.resubmission_policy === "until_due" ? "until_due" : "approval_only",
      });
    } else {
      const validDefaultClass =
        defaultClassId && eligibleClasses.some((c) => String(c.id) === defaultClassId)
          ? defaultClassId
          : eligibleClasses[0]?.id
            ? String(eligibleClasses[0].id)
            : "";
      const matchingDefaultSub =
        validDefaultClass && defaultSubjectId
          ? teachingAssignments.find(
              (t) =>
                String(t.class_id) === validDefaultClass &&
                String(t.subject_id) === defaultSubjectId
            )
          : undefined;
      reset({
        title: "",
        subject: matchingDefaultSub?.subject_name ?? "",
        subject_id: matchingDefaultSub ? String(matchingDefaultSub.subject_id) : "",
        description: "",
        due_date: toDatetimeLocalValue(),
        status: "active",
        class_id: validDefaultClass,
        assignment_type: "Assignment",
        max_marks: 100,
        unit: 1,
        allow_late: true,
        grace_period_minutes: 0,
        late_penalty_percent: 0,
        resubmission_policy: "approval_only",
      });
    }
  }, [
    open,
    editingAssignment,
    eligibleClasses,
    teachingAssignments,
    defaultClassId,
    defaultSubjectId,
    reset,
  ]);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const handleClassChange = (nextClassId: string) => {
    setValue("class_id", nextClassId, { shouldDirty: true, shouldValidate: false });
    setValue("subject_id", "", { shouldDirty: true, shouldValidate: false });
    setValue("subject", "", { shouldDirty: true, shouldValidate: false });
    setServerError(null);
  };

  const handleCstSubjectChange = (nextSubjectId: string) => {
    setValue("subject_id", nextSubjectId, { shouldDirty: true, shouldValidate: true });
    const matched = cstSubjectsForClass.find((s) => String(s.subject_id) === nextSubjectId);
    setValue("subject", matched?.subject_name ?? "", { shouldDirty: true, shouldValidate: true });
    setServerError(null);
  };

  const onSubmit = async (values: AssignmentFormValues) => {
    setServerError(null);
    const pdfErr = validateQuestionPdfFile(selectedFile);
    if (pdfErr) {
      setFileError(pdfErr);
      return;
    }

    if (isInstitutionalTeacher && !values.class_id && !isEditingLegacyStandalone) {
      setServerError("Please select an assigned class before saving this assignment.");
      return;
    }

    if (useCstSubjectSelect) {
      if (!values.class_id || !values.subject_id) {
        setServerError("Select an assigned subject for this class.");
        return;
      }
      const isEditingSameRevokedPair = Boolean(
        editingAssignment &&
          String(editingAssignment.class_id) === values.class_id &&
          String(editingAssignment.subject_id) === values.subject_id
      );
      const isAuthorizedPair = teachingAssignments.some(
        (t) =>
          String(t.class_id) === values.class_id && String(t.subject_id) === values.subject_id
      );
      if (!isAuthorizedPair && !isEditingSameRevokedPair) {
        setServerError("Selected class and subject pair is not in your teaching assignments.");
        return;
      }
    }

    const submitValues: AssignmentFormValues =
      editingAssignment &&
      editingAssignment.class_id !== null &&
      !useCstSubjectSelect &&
      values.subject.trim().toLowerCase() !== editingAssignment.subject.trim().toLowerCase()
        ? { ...values, subject_id: "" }
        : values;

    try {
      if (editingAssignment) {
        await updateMutation.mutateAsync({
          id: editingAssignment.id,
          input: {
            values: submitValues,
            file: selectedFile,
            omitPolicyFields: isInstitutionalPolicyManaged,
          },
        });
      } else {
        await createMutation.mutateAsync({
          values: submitValues,
          file: selectedFile,
          omitPolicyFields: isInstitutionalPolicyManaged,
        });
      }
      onClose();
    } catch (err) {
      setServerError(formatAssignmentApiError(err, "Failed to save assignment."));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Assignment" : "Create Assignment"}
      description={
        isEditing
          ? "Update assignment instructions, schedule, or attachment."
          : isInstitutionalTeacher
            ? "Publish a new assignment or draft for one of your assigned class–subject pairs."
            : "Publish a new assignment or save it as a draft for your class."
      }
      className="max-w-2xl"
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {serverError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {serverError}
          </div>
        ) : null}

        {isEditing && !isAuthorizedEditingPair ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
            You are no longer assigned to teach {editingAssignment?.subject} in this class. Saving changes requires active subject assignment.
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Title"
            placeholder="e.g. Compiler Design Lab 3"
            error={errors.title?.message}
            {...register("title")}
          />

          {useCstSubjectSelect ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="af-subject-id" className="text-xs font-semibold text-slate-700">
                Assigned Subject
              </label>
              <select
                id="af-subject-id"
                value={selectedSubjectIdRaw}
                disabled={hasSubmissionsLocked || (cstSubjectsForClass.length === 0 && !editingSubjectPreservedOption)}
                onChange={(e) => handleCstSubjectChange(e.target.value)}
                className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6] disabled:bg-slate-100 disabled:text-slate-500"
              >
                <option value="">
                  {cstSubjectsForClass.length > 0
                    ? "Select an assigned subject..."
                    : "No assigned subjects for this class"}
                </option>
                {cstSubjectsForClass.map((sub) => (
                  <option key={sub.subject_id} value={String(sub.subject_id)}>
                    {sub.subject_name ?? `Subject #${sub.subject_id}`}
                  </option>
                ))}
                {editingSubjectPreservedOption ? (
                  <option value={String(editingSubjectPreservedOption.subject_id)}>
                    {editingSubjectPreservedOption.subject_name} (Unassigned)
                  </option>
                ) : null}
              </select>
              {errors.subject?.message ? (
                <span className="text-xs font-medium text-red-600">{errors.subject.message}</span>
              ) : cstSubjectsForClass.length === 0 && selectedClassNum !== null ? (
                <span className="text-xs font-medium text-amber-700">
                  No subjects are assigned to you for this class.
                </span>
              ) : null}
            </div>
          ) : (
            <Input
              label="Subject"
              placeholder="e.g. Compiler Design"
              disabled={hasSubmissionsLocked}
              error={errors.subject?.message}
              {...register("subject", {
                onChange: (e) => {
                  if (
                    editingAssignment &&
                    editingAssignment.class_id !== null &&
                    !useCstSubjectSelect
                  ) {
                    const nextText = String(e.target.value ?? "").trim().toLowerCase();
                    const origText = editingAssignment.subject.trim().toLowerCase();
                    setValue(
                      "subject_id",
                      nextText === origText && editingAssignment.subject_id
                        ? String(editingAssignment.subject_id)
                        : "",
                      { shouldDirty: true }
                    );
                  }
                },
              })}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="af-class-id" className="text-xs font-semibold text-slate-700">
              Class
            </label>
            <select
              id="af-class-id"
              value={selectedClassIdRaw}
              disabled={hasSubmissionsLocked || isEditingLegacyStandalone}
              onChange={(e) => handleClassChange(e.target.value)}
              className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6] disabled:bg-slate-100 disabled:text-slate-500"
            >
              {allowStandaloneOption ? (
                <option value="">Standalone (No Class)</option>
              ) : eligibleClasses.length === 0 ? (
                <option value="">No assigned classes</option>
              ) : (
                <option value="">Select an assigned class...</option>
              )}
              {eligibleClasses.map((cls) => (
                <option key={cls.id} value={String(cls.id)}>
                  {cls.name}
                </option>
              ))}
            </select>
            {hasSubmissionsLocked ? (
              <span className="text-[11px] text-slate-500">
                Class and subject are locked after student submissions.
              </span>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="af-type" className="text-xs font-semibold text-slate-700">
              Type
            </label>
            <select
              id="af-type"
              className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6]"
              {...register("assignment_type")}
            >
              <option value="Assignment">Assignment</option>
              <option value="Test">Test</option>
              <option value="Quiz">Quiz</option>
              <option value="Lab">Lab</option>
              <option value="Project">Project</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="af-status" className="text-xs font-semibold text-slate-700">
              Publication Status
            </label>
            <select
              id="af-status"
              className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6]"
              {...register("status")}
            >
              <option value="active">Active (Published)</option>
              <option value="draft">Draft</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <Input
            label="Due Date"
            type="datetime-local"
            error={errors.due_date?.message}
            {...register("due_date")}
          />
          <Input
            label="Max Marks"
            type="number"
            step="0.5"
            error={errors.max_marks?.message}
            {...register("max_marks")}
          />
          <Input
            label="Unit"
            type="number"
            min={1}
            error={errors.unit?.message}
            {...register("unit")}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="af-desc" className="text-xs font-semibold text-slate-700">
            Instructions / Description
          </label>
          <textarea
            id="af-desc"
            rows={3}
            placeholder="Provide submission guidelines, rubric notes, or problem statement..."
            className="w-full rounded-[10px] border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6] focus:ring-3 focus:ring-[#3478F6]/20"
            {...register("description")}
          />
        </div>

        {isInstitutionalPolicyManaged ? (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Effective Class Policy
              </span>
              <div className="flex items-center gap-1.5">
                {!classPolicyQuery.isLoading && !classPolicyQuery.isError ? (
                  <Badge tone={classPolicyQuery.data ? "emerald" : "neutral"}>
                    {classPolicyQuery.data ? "Configured by Admin" : "System Defaults"}
                  </Badge>
                ) : null}
                <Badge tone="blue">Read-Only</Badge>
              </div>
            </div>

            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
              <Lock className="h-3 w-3 shrink-0 text-slate-500" />
              Submission policies for institutional classes are managed by your institution administrator.
            </p>

            {classPolicyQuery.isLoading ? (
              <p className="text-xs text-slate-500">Loading class policy...</p>
            ) : classPolicyQuery.isError ? (
              <ErrorState
                message={
                  classPolicyQuery.error instanceof ApiError && classPolicyQuery.error.status === 403
                    ? "Access restricted: You no longer have permission to view this class policy."
                    : classPolicyQuery.error instanceof Error
                      ? classPolicyQuery.error.message
                      : "Unable to load class policy."
                }
                onRetry={() => void classPolicyQuery.refetch()}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-700">
                <span>
                  Late Submissions:{" "}
                  <strong>{resolvedInstitutionalPolicy.allow_late ? "Allowed" : "Disallowed"}</strong>
                </span>
                <span>
                  Grace Period: <strong>{resolvedInstitutionalPolicy.grace_period_minutes ?? 0} mins</strong>
                </span>
                <span>
                  Late Penalty: <strong>{resolvedInstitutionalPolicy.late_penalty_percent ?? 0}%</strong>
                </span>
                <span>
                  Resubmission:{" "}
                  <strong>
                    {formatResubmissionPolicyLabel(resolvedInstitutionalPolicy.resubmission_policy)}
                  </strong>
                </span>
                <span>
                  Physical Sign:{" "}
                  <strong>
                    {resolvedInstitutionalPolicy.require_physical_sign ? "Required" : "Not Required"}
                  </strong>
                </span>
                {resolvedInstitutionalPolicy.block_grading_until_verified ? (
                  <span>
                    Grading: <strong>Blocked Until Verified</strong>
                  </span>
                ) : null}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
            <Input
              label="Grace Period (mins)"
              type="number"
              min={0}
              error={errors.grace_period_minutes?.message}
              {...register("grace_period_minutes")}
            />
            <Input
              label="Late Penalty (%)"
              type="number"
              step="any"
              min={0}
              max={100}
              error={errors.late_penalty_percent?.message}
              {...register("late_penalty_percent")}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="af-resub" className="text-xs font-semibold text-slate-700">
                Resubmission Policy
              </label>
              <select
                id="af-resub"
                className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6]"
                {...register("resubmission_policy")}
              >
                <option value="approval_only">Teacher Approval Only</option>
                <option value="until_due">Until Due Date</option>
              </select>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
          {!isInstitutionalPolicyManaged ? (
            <label className="inline-flex min-h-11 sm:min-h-0 items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-500"
                {...register("allow_late")}
              />
              Allow late submissions
            </label>
          ) : (
            <span className="text-xs font-medium text-slate-500">
              Question Attachment
            </span>
          )}

          <div className="flex min-w-0 max-w-full flex-col sm:items-end gap-1">
            <label className="text-xs font-semibold text-slate-700 break-all">
              Question PDF {editingAssignment?.file_name ? `(Current: ${editingAssignment.file_name})` : "(Optional)"}
            </label>
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setSelectedFile(file);
                setFileError(validateQuestionPdfFile(file));
              }}
              className="w-full max-w-full text-xs text-slate-600 file:mr-2.5 file:min-h-10 sm:file:min-h-0 file:rounded-lg file:border file:border-slate-200 file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-50"
            />
            {fileError ? <span className="text-xs font-medium text-red-600">{fileError}</span> : null}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? "Saving..." : isEditing ? "Save Changes" : "Create Assignment"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
