import { apiFetch, downloadAuthenticatedFile } from "@/lib/api/client";
import { API_BASE, API_ENDPOINTS } from "@/lib/api/endpoints";
import type { SemesterReportResponse } from "../types/report";

export function getSemesterReport(semesterId: number): Promise<SemesterReportResponse> {
  return apiFetch<SemesterReportResponse>(`${API_ENDPOINTS.semesters.list}/${semesterId}/report`);
}

export function downloadAssignmentCsv(assignmentId: number): Promise<string> {
  return downloadAuthenticatedFile(
    API_ENDPOINTS.assignments.exportCsv(assignmentId),
    `assignment_${assignmentId}_submissions.csv`
  );
}

export function downloadAssignmentZip(assignmentId: number): Promise<string> {
  return downloadAuthenticatedFile(
    API_ENDPOINTS.assignments.exportZip(assignmentId),
    `assignment_${assignmentId}_submissions.zip`
  );
}

export function downloadClassSummaryCsv(classId: number): Promise<string> {
  return downloadAuthenticatedFile(
    `${API_BASE}/api/analytics/classes/${classId}/reports/summary.csv`,
    `class_${classId}_summary_report.csv`
  );
}

export function downloadClassDetailedCsv(classId: number, subject: string): Promise<string> {
  return downloadAuthenticatedFile(
    `${API_BASE}/api/analytics/classes/${classId}/reports/detailed.csv?subject=${encodeURIComponent(subject)}`,
    `class_${classId}_${subject.toLowerCase()}_detailed_report.csv`
  );
}

export function downloadSemesterReportCsv(semesterId: number): Promise<string> {
  return downloadAuthenticatedFile(
    `${API_ENDPOINTS.semesters.list}/${semesterId}/report/export-csv`,
    `semester_${semesterId}_performance_report.csv`
  );
}

