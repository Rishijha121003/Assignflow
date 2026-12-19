import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { institutionKeys } from "@/features/institution/hooks/useInstitution";
import type { GradeSubmissionPayload } from "@/features/assignments/types/assignment";
import { ApiError } from "@/lib/api/client";
import {
  getSubmissionDetail,
  listGlobalSubmissions,
  listSubmissionVersions,
  releaseAssignmentGradesBulk,
  releaseSubmissionGrade,
  saveSubmissionGrade,
} from "../services/submissionsApi";

export function isRevocationApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && (err.status === 403 || err.status === 404);
}

export function invalidateSubmissionsRevocationCaches(
  qc: ReturnType<typeof useQueryClient>,
  options?: {
    assignmentId?: number | null;
    submissionId?: number | null;
    skipDetailSelfInvalidation?: boolean;
    skipVersionsSelfInvalidation?: boolean;
  }
) {
  void qc.invalidateQueries({ queryKey: ["global-submissions"] });
  void qc.invalidateQueries({ queryKey: ["submissions"] });
  void qc.invalidateQueries({ queryKey: ["assignments"] });
  void qc.invalidateQueries({ queryKey: ["assignment-classes"] });
  void qc.invalidateQueries({ queryKey: institutionKeys.teachingAssignments });
  void qc.invalidateQueries({ queryKey: ["dashboard"] });
  if (options?.assignmentId !== null && options?.assignmentId !== undefined) {
    void qc.invalidateQueries({ queryKey: ["assignment-submissions", options.assignmentId] });
  } else {
    void qc.invalidateQueries({ queryKey: ["assignment-submissions"] });
  }
  if (!options?.skipDetailSelfInvalidation) {
    if (options?.submissionId !== null && options?.submissionId !== undefined) {
      void qc.invalidateQueries({ queryKey: ["submission-detail", options.submissionId] });
    } else {
      void qc.invalidateQueries({ queryKey: ["submission-detail"] });
    }
  }
  if (!options?.skipVersionsSelfInvalidation) {
    if (options?.submissionId !== null && options?.submissionId !== undefined) {
      void qc.invalidateQueries({ queryKey: ["submission-versions", options.submissionId] });
    } else {
      void qc.invalidateQueries({ queryKey: ["submission-versions"] });
    }
  }
}

export function useGlobalSubmissions(enabled: boolean, userId?: number | null) {
  return useQuery({
    queryKey: ["global-submissions", userId ?? "current"],
    queryFn: () => listGlobalSubmissions(),
    enabled,
  });
}

export function useSubmissionDetail(
  submissionId: number | null,
  enabled: boolean,
  userId?: number | null
) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["submission-detail", submissionId, userId ?? "current"],
    queryFn: async () => {
      try {
        return await getSubmissionDetail(submissionId!);
      } catch (err) {
        if (isRevocationApiError(err)) {
          invalidateSubmissionsRevocationCaches(qc, {
            submissionId,
            skipDetailSelfInvalidation: true,
          });
        }
        throw err;
      }
    },
    enabled: enabled && submissionId !== null,
    retry: (failureCount, err) => {
      if (isRevocationApiError(err)) return false;
      return failureCount < 2;
    },
  });
}

export function useSubmissionVersions(
  submissionId: number | null,
  enabled: boolean,
  userId?: number | null
) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["submission-versions", submissionId, userId ?? "current"],
    queryFn: async () => {
      try {
        return await listSubmissionVersions(submissionId!);
      } catch (err) {
        if (isRevocationApiError(err)) {
          invalidateSubmissionsRevocationCaches(qc, {
            submissionId,
            skipVersionsSelfInvalidation: true,
          });
        }
        throw err;
      }
    },
    enabled: enabled && submissionId !== null,
    retry: (failureCount, err) => {
      if (isRevocationApiError(err)) return false;
      return failureCount < 2;
    },
  });
}

export function useGradeSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      assignmentId,
      submissionId,
      payload,
    }: {
      assignmentId: number;
      submissionId: number;
      payload: GradeSubmissionPayload;
    }) => saveSubmissionGrade(assignmentId, submissionId, payload),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["assignment-submissions", vars.assignmentId] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err, vars) => {
      if (isRevocationApiError(err)) {
        invalidateSubmissionsRevocationCaches(qc, {
          assignmentId: vars.assignmentId,
          submissionId: vars.submissionId,
        });
      }
    },
  });
}

export function useReleaseSingleSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      assignmentId,
      submissionId,
    }: {
      assignmentId: number;
      submissionId: number;
    }) => releaseSubmissionGrade(assignmentId, submissionId),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["assignment-submissions", vars.assignmentId] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err, vars) => {
      if (isRevocationApiError(err)) {
        invalidateSubmissionsRevocationCaches(qc, {
          assignmentId: vars.assignmentId,
          submissionId: vars.submissionId,
        });
      }
    },
  });
}

export function useBulkReleaseSubmissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      assignmentId,
      submissionIds,
    }: {
      assignmentId: number;
      submissionIds?: number[];
    }) => releaseAssignmentGradesBulk(assignmentId, submissionIds),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["assignment-submissions", vars.assignmentId] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail"] });
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err, vars) => {
      if (isRevocationApiError(err)) {
        invalidateSubmissionsRevocationCaches(qc, { assignmentId: vars.assignmentId });
      }
    },
  });
}
