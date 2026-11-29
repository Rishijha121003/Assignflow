import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  QuickSignItem,
  VerificationEventResponse,
  VerificationType,
} from "../types/verification";

export function getQuickSignGrid(
  classId: number,
  params?: { assignmentId?: number; statusFilter?: string }
): Promise<QuickSignItem[]> {
  const search = new URLSearchParams();
  if (params?.assignmentId) search.set("assignment_id", String(params.assignmentId));
  if (params?.statusFilter) search.set("status_filter", params.statusFilter);
  const qs = search.toString();
  const base = API_ENDPOINTS.classes.quickSignGrid(classId);
  return apiFetch<QuickSignItem[]>(qs ? `${base}?${qs}` : base);
}

export function verifySubmission(
  submissionId: number,
  verificationType: VerificationType
): Promise<VerificationEventResponse> {
  return apiFetch<VerificationEventResponse>(API_ENDPOINTS.submissions.verify(submissionId), {
    method: "POST",
    body: JSON.stringify({ verification_type: verificationType }),
  });
}

export function revokeVerification(
  submissionId: number,
  reason: string
): Promise<VerificationEventResponse> {
  return apiFetch<VerificationEventResponse>(
    API_ENDPOINTS.submissions.revokeVerification(submissionId),
    {
      method: "POST",
      body: JSON.stringify({ reason: reason.trim() }),
    }
  );
}

export function bulkVerifySubmissions(
  submissionIds: number[],
  verificationType: VerificationType
): Promise<VerificationEventResponse[]> {
  return apiFetch<VerificationEventResponse[]>(API_ENDPOINTS.submissions.verifyBulk, {
    method: "POST",
    body: JSON.stringify({
      submission_ids: submissionIds,
      verification_type: verificationType,
    }),
  });
}

export function getVerificationHistory(submissionId: number): Promise<VerificationEventResponse[]> {
  return apiFetch<VerificationEventResponse[]>(
    API_ENDPOINTS.submissions.verificationHistory(submissionId)
  );
}

