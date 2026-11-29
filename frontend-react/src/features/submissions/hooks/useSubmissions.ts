import { useQuery } from "@tanstack/react-query";
import { getSubmissionDetail, listGlobalSubmissions } from "../services/submissionsApi";

export function useGlobalSubmissions(enabled: boolean) {
  return useQuery({
    queryKey: ["global-submissions"],
    queryFn: () => listGlobalSubmissions(),
    enabled,
  });
}

export function useSubmissionDetail(submissionId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["submission-detail", submissionId],
    queryFn: () => getSubmissionDetail(submissionId!),
    enabled: enabled && submissionId !== null,
  });
}

