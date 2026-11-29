import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import type { SubjectResponse } from "@/features/classes/types/class";
import { useCreateClassResource } from "../hooks/useResources";
import {
  resourceFormSchema,
  validateResourceFile,
  type ResourceFormValues,
} from "../schemas/resourceSchemas";
import { RESOURCE_CATEGORIES } from "../types/resource";

interface AddResourceDialogProps {
  open: boolean;
  onClose: () => void;
  classId: number | null;
  subjects: SubjectResponse[];
}

export function AddResourceDialog({
  open,
  onClose,
  classId,
  subjects,
}: AddResourceDialogProps) {
  const createMutation = useCreateClassResource(classId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ResourceFormValues>({
    resolver: zodResolver(resourceFormSchema),
    defaultValues: {
      title: "",
      description: "",
      category: "General",
      subject_id: "",
      external_url: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setFileError(null);
    setServerError(null);
    reset({
      title: "",
      description: "",
      category: "General",
      subject_id: "",
      external_url: "",
    });
  }, [open, reset]);

  const onSubmit = async (values: ResourceFormValues) => {
    setServerError(null);
    const fErr = validateResourceFile(selectedFile);
    if (fErr) {
      setFileError(fErr);
      return;
    }
    if (!selectedFile && !values.external_url?.trim()) {
      setServerError("Provide either a document file or an external http(s):// URL.");
      return;
    }
    try {
      await createMutation.mutateAsync({ values, file: selectedFile });
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to add resource.");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add Course Resource"
      description="Upload a document (up to 10MB) or share an external reference link."
      className="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
        {serverError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {serverError}
          </div>
        ) : null}

        <Input
          label="Title"
          placeholder="e.g. Week 4 Lecture Slides"
          error={errors.title?.message}
          {...register("title")}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="res-category" className="text-xs font-semibold text-slate-700">
              Category
            </label>
            <select
              id="res-category"
              className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#3478F6]"
              {...register("category")}
            >
              {RESOURCE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="res-subject" className="text-xs font-semibold text-slate-700">
              Subject (Optional)
            </label>
            <select
              id="res-subject"
              className="h-10 rounded-[10px] border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#3478F6]"
              {...register("subject_id")}
            >
              <option value="">General Class Material</option>
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="res-desc" className="text-xs font-semibold text-slate-700">
            Description (Optional)
          </label>
          <textarea
            id="res-desc"
            rows={2}
            placeholder="Brief notes about this resource..."
            className="w-full rounded-[10px] border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6]"
            {...register("description")}
          />
        </div>

        <Input
          label="External URL (Optional)"
          placeholder="https://..."
          error={errors.external_url?.message}
          {...register("external_url")}
        />

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 block">
            Document File (Optional, Max 10MB)
          </label>
          <input
            type="file"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setSelectedFile(file);
              setFileError(validateResourceFile(file));
            }}
            className="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-100"
          />
          {fileError ? <p className="text-xs font-medium text-red-600">{fileError}</p> : null}
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={createMutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Uploading..." : "Add Resource"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

