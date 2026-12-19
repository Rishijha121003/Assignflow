import { ApiError, apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  GradeSubmissionPayload,
  ReleaseGradesResponse,
  SubmissionResponse,
  SubmissionVersionResponse,
} from "@/features/assignments/types/assignment";
import type { GlobalSubmissionItem } from "../types/submission";

export function formatSubmissionApiError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return err.message || "Your session has expired. Please sign in again.";
    }
    if (err.status === 403) {
      return (
        err.message ||
        "Access denied: You are no longer authorized for this class or assignment."
      );
    }
    if (err.status === 404) {
      return err.message || "The requested submission or assignment was not found.";
    }
    if (err.status === 422) {
      return err.message || "Please verify the marks and submission fields and try again.";
    }
    if (err.status === 400) {
      return err.message || fallback;
    }
    if (err.status >= 500) {
      return err.message || "Server error while processing the submission request.";
    }
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function listGlobalSubmissions(): Promise<GlobalSubmissionItem[]> {
  return apiFetch<GlobalSubmissionItem[]>(API_ENDPOINTS.submissions.list);
}

export function getSubmissionDetail(submissionId: number): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(`${API_ENDPOINTS.submissions.list}/${submissionId}`);
}

export function listSubmissionVersions(
  submissionId: number
): Promise<SubmissionVersionResponse[]> {
  return apiFetch<SubmissionVersionResponse[]>(
    `${API_ENDPOINTS.submissions.list}/${submissionId}/versions`
  );
}

export function saveSubmissionGrade(
  assignmentId: number,
  submissionId: number,
  payload: GradeSubmissionPayload
): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(
    `${API_ENDPOINTS.assignments.submissions(assignmentId)}/${submissionId}/grade`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export function releaseSubmissionGrade(
  assignmentId: number,
  submissionId: number
): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(
    `${API_ENDPOINTS.assignments.submissions(assignmentId)}/${submissionId}/release`,
    {
      method: "POST",
    }
  );
}

export function releaseAssignmentGradesBulk(
  assignmentId: number,
  submissionIds?: number[]
): Promise<ReleaseGradesResponse> {
  const hasIds = Array.isArray(submissionIds);
  return apiFetch<ReleaseGradesResponse>(
    `${API_ENDPOINTS.assignments.detail(assignmentId)}/release-grades`,
    {
      method: "POST",
      ...(hasIds ? { body: JSON.stringify({ submission_ids: submissionIds }) } : {}),
    }
  );
}
