import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useCreateClass, useSemestersList, useUpdateClass } from "../hooks/useClasses";
import { classFormSchema, type ClassFormValues } from "../schemas/classSchemas";
import type { ClassResponse } from "../types/class";

interface ClassFormDialogProps {
  open: boolean;
  onClose: () => void;
  editingClass: ClassResponse | null;
}

export function ClassFormDialog({ open, onClose, editingClass }: ClassFormDialogProps) {
  const semestersQuery = useSemestersList(open);
  const createMutation = useCreateClass();
  const updateMutation = useUpdateClass();
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(editingClass);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ClassFormValues>({
    resolver: zodResolver(classFormSchema),
    defaultValues: {
      name: "",
      description: "",
      semester_id: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    if (editingClass) {
      reset({
        name: editingClass.name,
        description: editingClass.description ?? "",
        semester_id: editingClass.semester_id ? String(editingClass.semester_id) : "",
      });
    } else {
      reset({
        name: "",
        description: "",
        semester_id: "",
      });
    }
  }, [open, editingClass, reset]);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = async (values: ClassFormValues) => {
    setServerError(null);
    try {
      if (editingClass) {
        const semVal = values.semester_id ? Number(values.semester_id) : 0;
        await updateMutation.mutateAsync({
          id: editingClass.id,
          payload: {
            name: values.name.trim(),
            description: values.description?.trim() ?? "",
            semester_id: semVal,
          },
        });
      } else {
        await createMutation.mutateAsync({
          name: values.name.trim(),
          description: values.description?.trim() || null,
          semester_id: values.semester_id ? Number(values.semester_id) : null,
        });
      }
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save class.");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Class" : "Create Class"}
      description={
        isEditing
          ? "Update class name, description, or semester assignment."
          : "Create a new class and automatically generate an invite code for students."
      }
      className="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
        {serverError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {serverError}
          </div>
        ) : null}

        <Input
          label="Class Name"
          placeholder="e.g. CSE 3A — Compiler Design"
          error={errors.name?.message}
          {...register("name")}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="cf-desc" className="text-xs font-semibold text-slate-700">
            Description (Optional)
          </label>
          <textarea
            id="cf-desc"
            rows={3}
            placeholder="Course overview, section notes, or schedule..."
            className="w-full rounded-[10px] border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6] focus:ring-3 focus:ring-[#3478F6]/20"
            {...register("description")}
          />
          {errors.description?.message ? (
            <p className="text-xs font-medium text-red-600">{errors.description.message}</p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="cf-semester" className="text-xs font-semibold text-slate-700">
            Semester (Optional)
          </label>
          <select
            id="cf-semester"
            className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6]"
            {...register("semester_id")}
          >
            <option value="">Independent (No Semester)</option>
            {(semestersQuery.data ?? []).map((sem) => (
              <option key={sem.id} value={String(sem.id)}>
                {sem.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? "Saving..." : isEditing ? "Save Changes" : "Create Class"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

