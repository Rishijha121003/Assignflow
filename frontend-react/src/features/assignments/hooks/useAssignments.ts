import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createAssignment,
  deleteAssignment,
  getEffectivePolicy,
  getMySubmission,
  getSubmissionVersions,
  gradeSubmission,
  listAssignmentClasses,
  listAssignmentSubmissions,
  listAssignments,
  listMySubmissions,
  publishAssignment,
  releaseAssignmentGrades,
  releaseSingleSubmissionGrade,
  submitAssignmentWork,
  updateAssignment,
  type AssignmentSaveInput,
} from "../services/assignmentsApi";
import type { GradeSubmissionPayload } from "../types/assignment";

export function useAssignmentsList(enabled: boolean) {
  return useQuery({
    queryKey: ["assignments"],
    queryFn: () => listAssignments(),
    enabled,
  });
}

export function useAssignmentClasses(enabled: boolean) {
  return useQuery({
    queryKey: ["assignment-classes"],
    queryFn: () => listAssignmentClasses(),
    enabled,
  });
}

export function useAssignmentSubmissions(assignmentId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["assignment-submissions", assignmentId],
    queryFn: () => listAssignmentSubmissions(assignmentId!),
    enabled: enabled && assignmentId !== null,
  });
}

export function useMySubmissionsList(enabled: boolean) {
  return useQuery({
    queryKey: ["my-submissions"],
    queryFn: () => listMySubmissions(),
    enabled,
  });
}

export function useMyAssignmentSubmission(assignmentId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["my-submission", assignmentId],
    queryFn: () => getMySubmission(assignmentId!),
    enabled: enabled && assignmentId !== null,
    retry: false,
  });
}

export function useSubmissionVersions(submissionId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["submission-versions", submissionId],
    queryFn: () => getSubmissionVersions(submissionId!),
    enabled: enabled && submissionId !== null,
  });
}

export function useEffectivePolicy(assignmentId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["effective-policy", assignmentId],
    queryFn: () => getEffectivePolicy(assignmentId!),
    enabled: enabled && assignmentId !== null,
  });
}

export function useCreateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AssignmentSaveInput) => createAssignment(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: AssignmentSaveInput }) =>
      updateAssignment(id, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function usePublishAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => publishAssignment(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteAssignment(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useSubmitAssignmentWork(assignmentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, notes }: { file: File; notes?: string }) =>
      submitAssignmentWork(assignmentId!, file, notes),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["my-submissions"] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["my-submission", assignmentId] });
      void qc.invalidateQueries({ queryKey: ["submission-versions"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useGradeSubmission(assignmentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ submissionId, payload }: { submissionId: number; payload: GradeSubmissionPayload }) =>
      gradeSubmission(assignmentId!, submissionId, payload),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ["assignment-submissions", assignmentId] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail", vars.submissionId] });
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useReleaseSingleGrade(assignmentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (submissionId: number) => releaseSingleSubmissionGrade(assignmentId!, submissionId),
    onSuccess: (_data, submissionId) => {
      void qc.invalidateQueries({ queryKey: ["assignment-submissions", assignmentId] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["submission-detail", submissionId] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useReleaseAllGrades(assignmentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => releaseAssignmentGrades(assignmentId!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["assignment-submissions", assignmentId] });
      void qc.invalidateQueries({ queryKey: ["global-submissions"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

