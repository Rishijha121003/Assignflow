import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { useJoinClass } from "../hooks/useClasses";
import { joinClassSchema, type JoinClassFormValues } from "../schemas/classSchemas";

interface JoinClassDialogProps {
  open: boolean;
  onClose: () => void;
}

export function JoinClassDialog({ open, onClose }: JoinClassDialogProps) {
  const joinMutation = useJoinClass();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<JoinClassFormValues>({
    resolver: zodResolver(joinClassSchema),
    defaultValues: { join_code: "" },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset({ join_code: "" });
  }, [open, reset]);

  const onSubmit = async (values: JoinClassFormValues) => {
    setServerError(null);
    try {
      await joinMutation.mutateAsync(values.join_code);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Unable to join class.");
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Join a Class"
      description="Enter the invite code shared by your teacher."
      className="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
        {serverError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {serverError}
          </div>
        ) : null}

        <Input
          label="Invite Code"
          placeholder="e.g. AF7K9M"
          error={errors.join_code?.message}
          {...register("join_code")}
        />

        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={joinMutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={joinMutation.isPending}>
            {joinMutation.isPending ? "Joining..." : "Join Class"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

