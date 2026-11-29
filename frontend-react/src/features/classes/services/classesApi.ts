import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { AssignmentResponse } from "@/features/assignments/types/assignment";
import type {
  ClassCreatePayload,
  ClassResponse,
  ClassUpdatePayload,
  SemesterOption,
  StudentEnrollmentResponse,
  SubjectResponse,
} from "../types/class";

export function listClasses(semesterId?: number): Promise<ClassResponse[]> {
  const url = semesterId
    ? `${API_ENDPOINTS.classes.list}?semester_id=${semesterId}`
    : API_ENDPOINTS.classes.list;
  return apiFetch<ClassResponse[]>(url);
}

export function createClass(payload: ClassCreatePayload): Promise<ClassResponse> {
  return apiFetch<ClassResponse>(API_ENDPOINTS.classes.list, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateClass(id: number, payload: ClassUpdatePayload): Promise<ClassResponse> {
  return apiFetch<ClassResponse>(API_ENDPOINTS.classes.detail(id), {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteClass(id: number): Promise<{ message: string; id: number }> {
  return apiFetch<{ message: string; id: number }>(API_ENDPOINTS.classes.detail(id), {
    method: "DELETE",
  });
}

export function joinClass(joinCode: string): Promise<ClassResponse> {
  return apiFetch<ClassResponse>(API_ENDPOINTS.classes.join, {
    method: "POST",
    body: JSON.stringify({ join_code: joinCode.trim().toUpperCase() }),
  });
}

export function listClassStudents(classId: number): Promise<StudentEnrollmentResponse[]> {
  return apiFetch<StudentEnrollmentResponse[]>(`${API_ENDPOINTS.classes.detail(classId)}/students`);
}

export function listClassSubjects(classId: number): Promise<SubjectResponse[]> {
  return apiFetch<SubjectResponse[]>(`${API_ENDPOINTS.classes.detail(classId)}/subjects`);
}

export function createClassSubject(classId: number, name: string): Promise<SubjectResponse> {
  return apiFetch<SubjectResponse>(`${API_ENDPOINTS.classes.detail(classId)}/subjects`, {
    method: "POST",
    body: JSON.stringify({ name: name.trim() }),
  });
}

export function listClassAssignments(classId: number): Promise<AssignmentResponse[]> {
  return apiFetch<AssignmentResponse[]>(`${API_ENDPOINTS.assignments.list}?class_id=${classId}`);
}

export function listSemesters(): Promise<SemesterOption[]> {
  return apiFetch<SemesterOption[]>(API_ENDPOINTS.semesters.list);
}

