import { apiFetch } from "@/lib/api/client";
import { API_BASE, API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  ClassOverviewResponse,
  LeaderboardResponse,
  StudentFeedbackItem,
  TeacherAlertsResponse,
} from "../types/analytics";

export function getClassOverview(classId: number, subject?: string): Promise<ClassOverviewResponse> {
  const qs = subject ? `?subject=${encodeURIComponent(subject)}` : "";
  return apiFetch<ClassOverviewResponse>(`${API_BASE}/api/analytics/classes/${classId}/overview${qs}`);
}

export function getClassLeaderboard(classId: number, subject: string): Promise<LeaderboardResponse> {
  return apiFetch<LeaderboardResponse>(API_ENDPOINTS.analytics.leaderboard(classId, subject));
}

export function getTeacherAlerts(classId: number, subject?: string): Promise<TeacherAlertsResponse> {
  const qs = subject ? `?subject=${encodeURIComponent(subject)}` : "";
  return apiFetch<TeacherAlertsResponse>(`${API_BASE}/api/analytics/classes/${classId}/alerts${qs}`);
}

export function getStudentFeedback(classId: number, subject?: string): Promise<StudentFeedbackItem[]> {
  const params = new URLSearchParams({ class_id: String(classId) });
  if (subject) params.set("subject", subject);
  return apiFetch<StudentFeedbackItem[]>(`${API_BASE}/api/analytics/student/feedback?${params.toString()}`);
}

