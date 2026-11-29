import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getClassPolicy, updateClassPolicy } from "../services/policiesApi";
import type { ClassPolicyUpdate } from "../types/policy";

export function useClassPolicy(classId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["class-policy", classId],
    queryFn: () => getClassPolicy(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useUpdateClassPolicy(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ClassPolicyUpdate) => updateClassPolicy(classId!, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["class-policy", classId] });
      void qc.invalidateQueries({ queryKey: ["effective-policy"] });
      void qc.invalidateQueries({ queryKey: ["analytics-leaderboard", classId] });
      void qc.invalidateQueries({ queryKey: ["quick-sign-grid", classId] });
    },
  });
}

