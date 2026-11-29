import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { DashboardResponse } from "@/types/dashboard";

export function useDashboardData(userId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["dashboard", userId],
    queryFn: () => apiFetch<DashboardResponse>(API_ENDPOINTS.dashboard),
    enabled,
  });
}

