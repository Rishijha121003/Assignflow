import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { SubmissionResponse } from "@/features/assignments/types/assignment";
import type { GlobalSubmissionItem } from "../types/submission";

export function listGlobalSubmissions(): Promise<GlobalSubmissionItem[]> {
  return apiFetch<GlobalSubmissionItem[]>(API_ENDPOINTS.submissions.list);
}

export function getSubmissionDetail(submissionId: number): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(`${API_ENDPOINTS.submissions.list}/${submissionId}`);
}

