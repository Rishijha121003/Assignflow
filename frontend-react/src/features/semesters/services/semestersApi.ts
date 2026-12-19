import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  SemesterCreatePayload,
  SemesterDashboardResponse,
  SemesterResponse,
  SemesterUpdatePayload,
} from "../types/semester";

export function listSemestersFull(statusFilter?: string): Promise<SemesterResponse[]> {
  const url =
    statusFilter && statusFilter !== "all"
      ? `${API_ENDPOINTS.semesters.list}?status_filter=${encodeURIComponent(statusFilter)}`
      : API_ENDPOINTS.semesters.list;
  return apiFetch<SemesterResponse[]>(url);
}

export function getSemesterDashboard(id: number): Promise<SemesterDashboardResponse> {
  return apiFetch<SemesterDashboardResponse>(`${API_ENDPOINTS.semesters.list}/${id}/dashboard`);
}

export function createSemester(payload: SemesterCreatePayload): Promise<SemesterResponse> {
  return apiFetch<SemesterResponse>(API_ENDPOINTS.semesters.list, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSemester(
  id: number,
  payload: SemesterUpdatePayload
): Promise<SemesterResponse> {
  return apiFetch<SemesterResponse>(`${API_ENDPOINTS.semesters.list}/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteSemester(id: number): Promise<{ message: string; id: number }> {
  return apiFetch<{ message: string; id: number }>(`${API_ENDPOINTS.semesters.list}/${id}`, {
    method: "DELETE",
  });
}

export function archiveSemester(id: number): Promise<SemesterResponse> {
  return apiFetch<SemesterResponse>(`${API_ENDPOINTS.semesters.list}/${id}/archive`, {
    method: "POST",
  });
}

export function finalizeSemester(id: number): Promise<SemesterResponse> {
  return apiFetch<SemesterResponse>(`${API_ENDPOINTS.semesters.list}/${id}/finalize`, {
    method: "POST",
  });
}

