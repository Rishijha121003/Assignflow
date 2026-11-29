import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  bulkVerifySubmissions,
  getQuickSignGrid,
  getVerificationHistory,
  revokeVerification,
  verifySubmission,
} from "../services/verificationApi";
import type { VerificationType } from "../types/verification";

export function useQuickSignGrid(
  classId: number | null,
  assignmentId: number | undefined,
  statusFilter: string | undefined,
  enabled: boolean
) {
  return useQuery({
    queryKey: ["quick-sign-grid", classId, assignmentId ?? "all", statusFilter ?? "all"],
    queryFn: () => getQuickSignGrid(classId!, { assignmentId, statusFilter }),
    enabled: enabled && classId !== null,
  });
}

export function useVerificationHistory(submissionId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["verification-history", submissionId],
    queryFn: () => getVerificationHistory(submissionId!),
    enabled: enabled && submissionId !== null,
  });
}

export function useVerifySubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      submissionId,
      verificationType,
    }: {
      submissionId: number;
      verificationType: VerificationType;
    }) => verifySubmission(submissionId, verificationType),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["quick-sign-grid"] });
      void qc.invalidateQueries({ queryKey: ["verification-history", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["assignment-submissions"] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useRevokeVerification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ submissionId, reason }: { submissionId: number; reason: string }) =>
      revokeVerification(submissionId, reason),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["quick-sign-grid"] });
      void qc.invalidateQueries({ queryKey: ["verification-history", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["assignment-submissions"] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useBulkVerifySubmissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      submissionIds,
      verificationType,
    }: {
      submissionIds: number[];
      verificationType: VerificationType;
    }) => bulkVerifySubmissions(submissionIds, verificationType),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["quick-sign-grid"] });
      void qc.invalidateQueries({ queryKey: ["verification-history"] });
      void qc.invalidateQueries({ queryKey: ["assignment-submissions"] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

