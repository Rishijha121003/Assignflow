import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useCreateAssignment, useUpdateAssignment } from "../hooks/useAssignments";
import {
  assignmentFormSchema,
  validateQuestionPdfFile,
  type AssignmentFormValues,
} from "../schemas/assignmentSchemas";
import type { AssignmentResponse, ClassOption } from "../types/assignment";

interface AssignmentFormDialogProps {
  open: boolean;
  onClose: () => void;
  classes: ClassOption[];
  editingAssignment: AssignmentResponse | null;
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
  editingAssignment,
}: AssignmentFormDialogProps) {
  const createMutation = useCreateAssignment();
  const updateMutation = useUpdateAssignment();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(editingAssignment);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.input<typeof assignmentFormSchema>, unknown, AssignmentFormValues>({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: {
      title: "",
      subject: "",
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

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setFileError(null);
    setServerError(null);
    if (editingAssignment) {
      reset({
        title: editingAssignment.title,
        subject: editingAssignment.subject,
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
      reset({
        title: "",
        subject: "",
        description: "",
        due_date: toDatetimeLocalValue(),
        status: "active",
        class_id: classes[0]?.id ? String(classes[0].id) : "",
        assignment_type: "Assignment",
        max_marks: 100,
        unit: 1,
        allow_late: true,
        grace_period_minutes: 0,
        late_penalty_percent: 0,
        resubmission_policy: "approval_only",
      });
    }
  }, [open, editingAssignment, classes, reset]);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = async (values: AssignmentFormValues) => {
    setServerError(null);
    const pdfErr = validateQuestionPdfFile(selectedFile);
    if (pdfErr) {
      setFileError(pdfErr);
      return;
    }

    try {
      if (editingAssignment) {
        await updateMutation.mutateAsync({
          id: editingAssignment.id,
          input: { values, file: selectedFile },
        });
      } else {
        await createMutation.mutateAsync({ values, file: selectedFile });
      }
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save assignment.");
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Title"
            placeholder="e.g. Compiler Design Lab 3"
            error={errors.title?.message}
            {...register("title")}
          />
          <Input
            label="Subject"
            placeholder="e.g. Compiler Design"
            error={errors.subject?.message}
            {...register("subject")}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="af-class-id" className="text-xs font-semibold text-slate-700">
              Class
            </label>
            <select
              id="af-class-id"
              className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6]"
              {...register("class_id")}
            >
              <option value="">Standalone (No Class)</option>
              {classes.map((cls) => (
                <option key={cls.id} value={String(cls.id)}>
                  {cls.name}
                </option>
              ))}
            </select>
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

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
          <label className="inline-flex min-h-11 sm:min-h-0 items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-500"
              {...register("allow_late")}
            />
            Allow late submissions
          </label>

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
