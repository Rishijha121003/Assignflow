import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  AcademicUnitCreatePayload,
  AcademicUnitResponse,
  AcademicUnitUpdatePayload,
  AdminEnrollStudentPayload,
  AssignSubjectTeacherPayload,
  ClassSubjectTeacherResponse,
  InstitutionOverviewResponse,
  InstitutionalClassResponse,
  InstitutionalSemesterResponse,
  InstitutionalTeacherResponse,
  SecurityAuditLogPageResponse,
  StudentEnrollmentResponse,
  SubjectResponse,
  TeacherCreatePayload,
  TeacherInvitePayload,
  TeacherStatusUpdatePayload,
  UnitClassCreatePayload,
  UnitClassUpdatePayload,
  UnitSemesterCreatePayload,
  UnitSubjectCreatePayload,
  UnitSubjectUpdatePayload,
  VerifiedStudentCreatePayload,
  VerifiedStudentRecordResponse,
} from "../types/institution";

export async function getInstitutionOverview(): Promise<InstitutionOverviewResponse> {
  return apiFetch<InstitutionOverviewResponse>(API_ENDPOINTS.institution.overview, {
    method: "GET",
  });
}

export async function listAdminUnits(): Promise<AcademicUnitResponse[]> {
  return apiFetch<AcademicUnitResponse[]>(API_ENDPOINTS.institution.units, {
    method: "GET",
  });
}

export async function createAcademicUnit(
  payload: AcademicUnitCreatePayload
): Promise<AcademicUnitResponse> {
  return apiFetch<AcademicUnitResponse>(API_ENDPOINTS.institution.units, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateAcademicUnit(
  unitId: number,
  payload: AcademicUnitUpdatePayload
): Promise<AcademicUnitResponse> {
  return apiFetch<AcademicUnitResponse>(API_ENDPOINTS.institution.unitDetail(unitId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function listUnitTeachers(
  unitId: number,
  activeOnly = false
): Promise<InstitutionalTeacherResponse[]> {
  return apiFetch<InstitutionalTeacherResponse[]>(
    API_ENDPOINTS.institution.unitTeachers(unitId, activeOnly),
    { method: "GET" }
  );
}

export async function createUnitTeacher(
  unitId: number,
  payload: TeacherCreatePayload
): Promise<InstitutionalTeacherResponse> {
  return apiFetch<InstitutionalTeacherResponse>(
    API_ENDPOINTS.institution.unitTeachers(unitId),
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function inviteUnitTeacher(
  unitId: number,
  payload: TeacherInvitePayload
): Promise<InstitutionalTeacherResponse> {
  return apiFetch<InstitutionalTeacherResponse>(
    API_ENDPOINTS.institution.unitTeacherInvite(unitId),
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function reinviteUnitTeacher(
  unitId: number,
  teacherId: number
): Promise<InstitutionalTeacherResponse> {
  return apiFetch<InstitutionalTeacherResponse>(
    API_ENDPOINTS.institution.unitTeacherReinvite(unitId, teacherId),
    { method: "POST" }
  );
}

export async function revokeUnitTeacherInvite(
  unitId: number,
  teacherId: number
): Promise<void> {
  await apiFetch<void>(API_ENDPOINTS.institution.unitTeacherRevokeInvite(unitId, teacherId), {
    method: "POST",
  });
}

export async function listUnitStudentRoster(
  unitId: number
): Promise<VerifiedStudentRecordResponse[]> {
  return apiFetch<VerifiedStudentRecordResponse[]>(
    API_ENDPOINTS.institution.unitStudentRoster(unitId),
    { method: "GET" }
  );
}

export async function addUnitStudentRoster(
  unitId: number,
  payload: VerifiedStudentCreatePayload
): Promise<VerifiedStudentRecordResponse> {
  return apiFetch<VerifiedStudentRecordResponse>(
    API_ENDPOINTS.institution.unitStudentRoster(unitId),
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function revokeUnitStudentRoster(
  unitId: number,
  recordId: number
): Promise<void> {
  await apiFetch<void>(API_ENDPOINTS.institution.unitStudentRosterDetail(unitId, recordId), {
    method: "DELETE",
  });
}

export async function updateUnitTeacherStatus(
  unitId: number,
  teacherId: number,
  payload: TeacherStatusUpdatePayload
): Promise<InstitutionalTeacherResponse> {
  return apiFetch<InstitutionalTeacherResponse>(
    API_ENDPOINTS.institution.unitTeacherStatus(unitId, teacherId),
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function listUnitSemesters(unitId: number): Promise<InstitutionalSemesterResponse[]> {
  return apiFetch<InstitutionalSemesterResponse[]>(
    API_ENDPOINTS.institution.unitSemesters(unitId),
    { method: "GET" }
  );
}

export async function createUnitSemester(
  unitId: number,
  payload: UnitSemesterCreatePayload
): Promise<InstitutionalSemesterResponse> {
  return apiFetch<InstitutionalSemesterResponse>(
    API_ENDPOINTS.institution.unitSemesters(unitId),
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function listUnitClasses(unitId: number): Promise<InstitutionalClassResponse[]> {
  return apiFetch<InstitutionalClassResponse[]>(
    API_ENDPOINTS.institution.unitClasses(unitId),
    { method: "GET" }
  );
}

export async function createUnitClass(
  unitId: number,
  payload: UnitClassCreatePayload
): Promise<InstitutionalClassResponse> {
  return apiFetch<InstitutionalClassResponse>(
    API_ENDPOINTS.institution.unitClasses(unitId),
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateUnitClass(
  classId: number,
  payload: UnitClassUpdatePayload
): Promise<InstitutionalClassResponse> {
  return apiFetch<InstitutionalClassResponse>(API_ENDPOINTS.institution.classDetail(classId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function listClassSubjectsForAdmin(classId: number): Promise<SubjectResponse[]> {
  return apiFetch<SubjectResponse[]>(API_ENDPOINTS.institution.classSubjects(classId), {
    method: "GET",
  });
}

export async function createClassSubjectForAdmin(
  classId: number,
  payload: UnitSubjectCreatePayload
): Promise<SubjectResponse> {
  return apiFetch<SubjectResponse>(API_ENDPOINTS.institution.classSubjects(classId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateClassSubjectForAdmin(
  classId: number,
  subjectId: number,
  payload: UnitSubjectUpdatePayload
): Promise<SubjectResponse> {
  return apiFetch<SubjectResponse>(
    API_ENDPOINTS.institution.classSubjectDetail(classId, subjectId),
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteClassSubjectForAdmin(
  classId: number,
  subjectId: number
): Promise<void> {
  await apiFetch<void>(API_ENDPOINTS.institution.classSubjectDetail(classId, subjectId), {
    method: "DELETE",
  });
}

export async function listClassTeacherAssignments(
  classId: number
): Promise<ClassSubjectTeacherResponse[]> {
  return apiFetch<ClassSubjectTeacherResponse[]>(
    API_ENDPOINTS.institution.classTeacherAssignments(classId),
    { method: "GET" }
  );
}

export async function assignOrReassignSubjectTeacher(
  classId: number,
  subjectId: number,
  payload: AssignSubjectTeacherPayload
): Promise<ClassSubjectTeacherResponse> {
  return apiFetch<ClassSubjectTeacherResponse>(
    API_ENDPOINTS.institution.classSubjectTeacher(classId, subjectId),
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function unassignSubjectTeacher(classId: number, subjectId: number): Promise<void> {
  await apiFetch<void>(API_ENDPOINTS.institution.classSubjectTeacher(classId, subjectId), {
    method: "DELETE",
  });
}

export async function listClassStudentsForAdmin(
  classId: number
): Promise<StudentEnrollmentResponse[]> {
  return apiFetch<StudentEnrollmentResponse[]>(API_ENDPOINTS.institution.classStudents(classId), {
    method: "GET",
  });
}

export async function enrollStudentInClassForAdmin(
  classId: number,
  payload: AdminEnrollStudentPayload
): Promise<StudentEnrollmentResponse> {
  return apiFetch<StudentEnrollmentResponse>(API_ENDPOINTS.institution.classStudents(classId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeStudentFromClassForAdmin(
  classId: number,
  studentId: number
): Promise<void> {
  await apiFetch<void>(API_ENDPOINTS.institution.classStudentDetail(classId, studentId), {
    method: "DELETE",
  });
}

export async function listTeachingAssignments(): Promise<ClassSubjectTeacherResponse[]> {
  return apiFetch<ClassSubjectTeacherResponse[]>(API_ENDPOINTS.institution.teachingAssignments, {
    method: "GET",
  });
}

export async function listSecurityAuditLogs(
  limit = 50,
  offset = 0
): Promise<SecurityAuditLogPageResponse> {
  return apiFetch<SecurityAuditLogPageResponse>(API_ENDPOINTS.institution.auditLogs(limit, offset), {
    method: "GET",
  });
}
