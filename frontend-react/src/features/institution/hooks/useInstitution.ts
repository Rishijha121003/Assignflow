import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addUnitStudentRoster,
  assignOrReassignSubjectTeacher,
  createAcademicUnit,
  createClassSubjectForAdmin,
  createUnitClass,
  createUnitSemester,
  createUnitTeacher,
  deleteClassSubjectForAdmin,
  enrollStudentInClassForAdmin,
  getInstitutionOverview,
  inviteUnitTeacher,
  listAdminUnits,
  listClassStudentsForAdmin,
  listClassSubjectsForAdmin,
  listClassTeacherAssignments,
  listSecurityAuditLogs,
  listTeachingAssignments,
  listUnitClasses,
  listUnitSemesters,
  listUnitStudentRoster,
  listUnitTeachers,
  reinviteUnitTeacher,
  removeStudentFromClassForAdmin,
  revokeUnitStudentRoster,
  revokeUnitTeacherInvite,
  unassignSubjectTeacher,
  updateAcademicUnit,
  updateClassSubjectForAdmin,
  updateUnitClass,
  updateUnitTeacherStatus,
} from "../services/institutionApi";
import type {
  AcademicUnitCreatePayload,
  AcademicUnitUpdatePayload,
  AdminEnrollStudentPayload,
  AssignSubjectTeacherPayload,
  TeacherCreatePayload,
  TeacherInvitePayload,
  TeacherStatusUpdatePayload,
  UnitClassCreatePayload,
  UnitClassUpdatePayload,
  UnitSemesterCreatePayload,
  UnitSubjectCreatePayload,
  UnitSubjectUpdatePayload,
  VerifiedStudentCreatePayload,
} from "../types/institution";

export const institutionKeys = {
  overview: ["institution", "overview"] as const,
  units: ["institution", "units"] as const,
  teachersRoot: ["institution", "teachers"] as const,
  teachers: (unitId: number, activeOnly = false) =>
    ["institution", "teachers", unitId, { activeOnly }] as const,
  studentRosterRoot: ["institution", "student-roster"] as const,
  studentRoster: (unitId: number) => ["institution", "student-roster", unitId] as const,
  semestersRoot: ["institution", "semesters"] as const,
  semesters: (unitId: number) => ["institution", "semesters", unitId] as const,
  classesRoot: ["institution", "classes"] as const,
  classes: (unitId: number) => ["institution", "classes", unitId] as const,
  classSubjects: (classId: number) => ["institution", "class-subjects", classId] as const,
  classAssignmentsRoot: ["institution", "class-assignments"] as const,
  classAssignments: (classId: number) => ["institution", "class-assignments", classId] as const,
  classStudents: (classId: number) => ["institution", "class-students", classId] as const,
  teachingAssignments: ["institution", "teaching-assignments"] as const,
};

export function useInstitutionOverview(enabled = true) {
  return useQuery({
    queryKey: institutionKeys.overview,
    queryFn: getInstitutionOverview,
    enabled,
  });
}

export function useAdminUnits(enabled = true) {
  return useQuery({
    queryKey: institutionKeys.units,
    queryFn: listAdminUnits,
    enabled,
  });
}

export function useCreateAcademicUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AcademicUnitCreatePayload) => createAcademicUnit(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.overview });
      void qc.invalidateQueries({ queryKey: institutionKeys.units });
    },
  });
}

export function useUpdateAcademicUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ unitId, payload }: { unitId: number; payload: AcademicUnitUpdatePayload }) =>
      updateAcademicUnit(unitId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.overview });
      void qc.invalidateQueries({ queryKey: institutionKeys.units });
    },
  });
}

export function useUnitTeachers(unitId: number | null, activeOnly = false, enabled = true) {
  return useQuery({
    queryKey:
      unitId !== null
        ? institutionKeys.teachers(unitId, activeOnly)
        : (["institution", "teachers", "none"] as const),
    queryFn: () => listUnitTeachers(unitId!, activeOnly),
    enabled: enabled && unitId !== null,
  });
}

export function useCreateUnitTeacher(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: TeacherCreatePayload) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return createUnitTeacher(unitId, payload);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useInviteUnitTeacher(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: TeacherInvitePayload) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return inviteUnitTeacher(unitId, payload);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useReinviteUnitTeacher(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (teacherId: number) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return reinviteUnitTeacher(unitId, teacherId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useRevokeUnitTeacherInvite(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (teacherId: number) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return revokeUnitTeacherInvite(unitId, teacherId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useUnitStudentRoster(unitId: number | null, enabled = true) {
  return useQuery({
    queryKey:
      unitId !== null
        ? institutionKeys.studentRoster(unitId)
        : (["institution", "student-roster", "none"] as const),
    queryFn: () => listUnitStudentRoster(unitId!),
    enabled: enabled && unitId !== null,
  });
}

export function useAddUnitStudentRoster(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: VerifiedStudentCreatePayload) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return addUnitStudentRoster(unitId, payload);
    },
    onSuccess: () => {
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.studentRoster(unitId) });
      }
    },
  });
}

export function useRevokeUnitStudentRoster(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (recordId: number) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return revokeUnitStudentRoster(unitId, recordId);
    },
    onSuccess: () => {
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.studentRoster(unitId) });
      }
    },
  });
}

export function useUpdateUnitTeacherStatus(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      teacherId,
      payload,
    }: {
      teacherId: number;
      payload: TeacherStatusUpdatePayload;
    }) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return updateUnitTeacherStatus(unitId, teacherId, payload);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
      void qc.invalidateQueries({ queryKey: institutionKeys.classAssignmentsRoot });
    },
  });
}

export function useUnitSemesters(unitId: number | null, enabled = true) {
  return useQuery({
    queryKey:
      unitId !== null
        ? institutionKeys.semesters(unitId)
        : (["institution", "semesters", "none"] as const),
    queryFn: () => listUnitSemesters(unitId!),
    enabled: enabled && unitId !== null,
  });
}

export function useCreateUnitSemester(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UnitSemesterCreatePayload) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return createUnitSemester(unitId, payload);
    },
    onSuccess: () => {
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.semesters(unitId) });
      }
    },
  });
}

export function useUnitClasses(unitId: number | null, enabled = true) {
  return useQuery({
    queryKey:
      unitId !== null
        ? institutionKeys.classes(unitId)
        : (["institution", "classes", "none"] as const),
    queryFn: () => listUnitClasses(unitId!),
    enabled: enabled && unitId !== null,
  });
}

export function useCreateUnitClass(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UnitClassCreatePayload) => {
      if (unitId === null) {
        return Promise.reject(new Error("Select an academic unit first."));
      }
      return createUnitClass(unitId, payload);
    },
    onSuccess: () => {
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classes(unitId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.semesters(unitId) });
      }
    },
  });
}

export function useUpdateUnitClass(unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      classId,
      payload,
    }: {
      classId: number;
      payload: UnitClassUpdatePayload;
    }) => updateUnitClass(classId, payload),
    onSuccess: (_data, vars) => {
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classes(unitId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.semesters(unitId) });
      }
      void qc.invalidateQueries({ queryKey: institutionKeys.classAssignments(vars.classId) });
    },
  });
}

export function useClassSubjectsForAdmin(classId: number | null, enabled = true) {
  return useQuery({
    queryKey:
      classId !== null
        ? institutionKeys.classSubjects(classId)
        : (["institution", "class-subjects", "none"] as const),
    queryFn: () => listClassSubjectsForAdmin(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useCreateClassSubjectForAdmin(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UnitSubjectCreatePayload) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return createClassSubjectForAdmin(classId, payload);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classSubjects(classId) });
      }
    },
  });
}

export function useUpdateClassSubjectForAdmin(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      subjectId,
      payload,
    }: {
      subjectId: number;
      payload: UnitSubjectUpdatePayload;
    }) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return updateClassSubjectForAdmin(classId, subjectId, payload);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classSubjects(classId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.classAssignments(classId) });
      }
    },
  });
}

export function useDeleteClassSubjectForAdmin(classId: number | null, unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (subjectId: number) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return deleteClassSubjectForAdmin(classId, subjectId);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classSubjects(classId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.classAssignments(classId) });
      }
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classes(unitId) });
      }
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useClassTeacherAssignments(classId: number | null, enabled = true) {
  return useQuery({
    queryKey:
      classId !== null
        ? institutionKeys.classAssignments(classId)
        : (["institution", "class-assignments", "none"] as const),
    queryFn: () => listClassTeacherAssignments(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useAssignOrReassignSubjectTeacher(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      subjectId,
      payload,
    }: {
      subjectId: number;
      payload: AssignSubjectTeacherPayload;
    }) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return assignOrReassignSubjectTeacher(classId, subjectId, payload);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classAssignments(classId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.classSubjects(classId) });
      }
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useUnassignSubjectTeacher(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (subjectId: number) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return unassignSubjectTeacher(classId, subjectId);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classAssignments(classId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.classSubjects(classId) });
      }
      void qc.invalidateQueries({ queryKey: institutionKeys.teachersRoot });
    },
  });
}

export function useClassStudentsForAdmin(classId: number | null, enabled = true) {
  return useQuery({
    queryKey:
      classId !== null
        ? institutionKeys.classStudents(classId)
        : (["institution", "class-students", "none"] as const),
    queryFn: () => listClassStudentsForAdmin(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useEnrollStudentForAdmin(classId: number | null, unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AdminEnrollStudentPayload) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return enrollStudentInClassForAdmin(classId, payload);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classStudents(classId) });
      }
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classes(unitId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.semesters(unitId) });
      }
    },
  });
}

export function useRemoveStudentForAdmin(classId: number | null, unitId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (studentId: number) => {
      if (classId === null) {
        return Promise.reject(new Error("Select a class first."));
      }
      return removeStudentFromClassForAdmin(classId, studentId);
    },
    onSuccess: () => {
      if (classId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classStudents(classId) });
      }
      if (unitId !== null) {
        void qc.invalidateQueries({ queryKey: institutionKeys.classes(unitId) });
        void qc.invalidateQueries({ queryKey: institutionKeys.semesters(unitId) });
      }
    },
  });
}

export function useTeachingAssignments(enabled = true) {
  return useQuery({
    queryKey: institutionKeys.teachingAssignments,
    queryFn: listTeachingAssignments,
    enabled,
  });
}

export function useSecurityAuditLogs(enabled = true, limit = 50, offset = 0) {
  return useQuery({
    queryKey: ["institution", "audit-logs", { limit, offset }] as const,
    queryFn: () => listSecurityAuditLogs(limit, offset),
    enabled,
  });
}
