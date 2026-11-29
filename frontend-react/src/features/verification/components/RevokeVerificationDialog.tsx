import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useRevokeVerification } from "../hooks/useVerification";
import {
  revokeVerificationSchema,
  type RevokeVerificationFormValues,
} from "../schemas/verificationSchemas";
import type { QuickSignItem } from "../types/verification";

interface RevokeVerificationDialogProps {
  item: QuickSignItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RevokeVerificationDialog({
  item,
  onClose,
  onSuccess,
}: RevokeVerificationDialogProps) {
  const revokeMutation = useRevokeVerification();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RevokeVerificationFormValues>({
    resolver: zodResolver(revokeVerificationSchema),
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (!item) return;
    setServerError(null);
    reset({ reason: "" });
  }, [item, reset]);

  if (!item) return null;

  const onSubmit = async (values: RevokeVerificationFormValues) => {
    setServerError(null);
    try {
      await revokeMutation.mutateAsync({
        submissionId: item.submission_id,
        reason: values.reason,
      });
      onSuccess(`Verification revoked for ${item.student_name}.`);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to revoke verification.");
    }
  };

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title="Revoke Physical Verification"
      description={`${item.student_name} · ${item.assignment_title}`}
      className="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
        {serverError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {serverError}
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="revoke-reason" className="text-xs font-semibold text-slate-700">
            Mandatory Audit Reason
          </label>
          <textarea
            id="revoke-reason"
            rows={3}
            placeholder="Explain why physical verification is being revoked (min 5 characters)..."
            className="w-full rounded-[10px] border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#3478F6] focus:ring-3 focus:ring-[#3478F6]/20"
            {...register("reason")}
          />
          {errors.reason?.message ? (
            <p className="text-xs font-medium text-red-600">{errors.reason.message}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={revokeMutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={revokeMutation.isPending}>
            {revokeMutation.isPending ? "Revoking..." : "Revoke Verification"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

