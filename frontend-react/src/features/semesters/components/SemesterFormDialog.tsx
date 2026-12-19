import { zodResolver } from "@hookform/resolvers/zod";
import { useContext, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { AuthContext } from "@/features/auth/useAuth";
import { toLocalDateKey } from "@/features/calendar/utils/dateUtils";
import { useCreateSemester, useUpdateSemester } from "../hooks/useSemesters";
import { semesterFormSchema, type SemesterFormValues } from "../schemas/semesterSchemas";
import {
  canTeacherManageSemester,
  isInstitutionalSemester,
  type SemesterResponse,
} from "../types/semester";

interface SemesterFormDialogProps {
  open: boolean;
  onClose: () => void;
  editingSemester: SemesterResponse | null;
}

function defaultStartDate(): string {
  return toLocalDateKey(new Date());
}

function defaultEndDate(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 5);
  return toLocalDateKey(d);
}

export function SemesterFormDialog({
  open,
  onClose,
  editingSemester,
}: SemesterFormDialogProps) {
  const auth = useContext(AuthContext);
  const currentUserId = auth?.user?.id;
  const createMutation = useCreateSemester();
  const updateMutation = useUpdateSemester();
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(editingSemester);
  const isBlockedEdit =
    Boolean(editingSemester) &&
    (isInstitutionalSemester(editingSemester) ||
      !canTeacherManageSemester(editingSemester, currentUserId));

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SemesterFormValues>({
    resolver: zodResolver(semesterFormSchema),
    defaultValues: {
      name: "",
      academic_year: `${new Date().getFullYear()} - ${new Date().getFullYear() + 1}`,
      start_date: defaultStartDate(),
      end_date: defaultEndDate(),
      status: "active",
      program: "B.Tech CSE",
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    if (editingSemester) {
      reset({
        name: editingSemester.name,
        academic_year: editingSemester.academic_year,
        start_date: editingSemester.start_date,
        end_date: editingSemester.end_date,
        status:
          editingSemester.status === "completed" || editingSemester.status === "archived"
            ? editingSemester.status
            : "active",
        program: editingSemester.program ?? "B.Tech CSE",
      });
    } else {
      reset({
        name: "",
        academic_year: `${new Date().getFullYear()} - ${new Date().getFullYear() + 1}`,
        start_date: defaultStartDate(),
        end_date: defaultEndDate(),
        status: "active",
        program: "B.Tech CSE",
      });
    }
  }, [open, editingSemester, reset]);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = async (values: SemesterFormValues) => {
    setServerError(null);
    if (isBlockedEdit) {
      setServerError("Institutional or unowned semesters are managed by your Admin and cannot be edited here.");
      return;
    }
    try {
      if (editingSemester) {
        await updateMutation.mutateAsync({
          id: editingSemester.id,
          payload: {
            name: values.name.trim(),
            academic_year: values.academic_year.trim(),
            start_date: values.start_date,
            end_date: values.end_date,
            status: values.status,
            program: values.program?.trim() || "B.Tech CSE",
          },
        });
      } else {
        await createMutation.mutateAsync({
          name: values.name.trim(),
          academic_year: values.academic_year.trim(),
          start_date: values.start_date,
          end_date: values.end_date,
          status: values.status,
          program: values.program?.trim() || "B.Tech CSE",
        });
      }
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save semester.");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Semester" : "Create Semester"}
      description={
        isEditing
          ? "Update semester dates, status, or program details."
          : "Create an academic semester to organize classes and reports."
      }
      className="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
        {serverError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {serverError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Semester Name"
            placeholder="e.g. Semester 7"
            error={errors.name?.message}
            {...register("name")}
          />
          <Input
            label="Academic Year"
            placeholder="e.g. 2026 - 2027"
            error={errors.academic_year?.message}
            {...register("academic_year")}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Start Date"
            type="date"
            error={errors.start_date?.message}
            {...register("start_date")}
          />
          <Input
            label="End Date"
            type="date"
            error={errors.end_date?.message}
            {...register("end_date")}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Program"
            placeholder="e.g. B.Tech CSE"
            error={errors.program?.message}
            {...register("program")}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sem-status" className="text-xs font-semibold text-slate-700">
              Status
            </label>
            <select
              id="sem-status"
              className="h-11 sm:h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 outline-none focus:border-[#3478F6]"
              {...register("status")}
            >
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isPending}>
            {isPending ? "Saving..." : isEditing ? "Save Changes" : "Create Semester"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

