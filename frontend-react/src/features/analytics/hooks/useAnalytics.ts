import { useQuery } from "@tanstack/react-query";
import {
  getClassLeaderboard,
  getClassOverview,
  getStudentFeedback,
  getTeacherAlerts,
} from "../services/analyticsApi";

export function useClassOverview(classId: number | null, subject: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["analytics-overview", classId, subject ?? "all"],
    queryFn: () => getClassOverview(classId!, subject),
    enabled: enabled && classId !== null,
  });
}

export function useClassLeaderboard(classId: number | null, subject: string, enabled: boolean) {
  return useQuery({
    queryKey: ["analytics-leaderboard", classId, subject],
    queryFn: () => getClassLeaderboard(classId!, subject),
    enabled: enabled && classId !== null && Boolean(subject),
  });
}

export function useTeacherAlerts(classId: number | null, subject: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["analytics-alerts", classId, subject ?? "all"],
    queryFn: () => getTeacherAlerts(classId!, subject),
    enabled: enabled && classId !== null,
  });
}

export function useStudentFeedback(classId: number | null, subject: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["analytics-student-feedback", classId, subject ?? "all"],
    queryFn: () => getStudentFeedback(classId!, subject),
    enabled: enabled && classId !== null,
  });
}

