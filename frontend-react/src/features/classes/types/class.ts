export interface ClassResponse {
  id: number;
  name: string;
  description: string | null;
  join_code: string;
  teacher_id: number | null;
  teacher_name: string | null;
  semester_id: number | null;
  semester_name: string | null;
  academic_unit_id?: number | null;
  student_count: number;
  assignment_count: number;
  created_at: string;
  updated_at: string;
}

/**
 * Identifies an institutional class using the explicit `academic_unit_id` indicator
 * from the backend schema rather than relying on `teacher_id === null` alone.
 */
export function isInstitutionalClass(
  cls: Pick<ClassResponse, "academic_unit_id"> | null | undefined
): boolean {
  return Boolean(cls && cls.academic_unit_id !== null && cls.academic_unit_id !== undefined);
}

/**
 * Determines whether the current Teacher can mutate a class (edit, delete, add subjects,
 * or configure class policy). Institutional classes and unowned classes fail closed.
 */
export function canTeacherManageClass(
  cls: Partial<Pick<ClassResponse, "academic_unit_id" | "teacher_id">> | null | undefined,
  teacherId?: number
): boolean {
  if (!cls || isInstitutionalClass(cls)) {
    return false;
  }
  if (cls.teacher_id === null) {
    return false;
  }
  if (teacherId !== undefined && cls.teacher_id !== undefined) {
    return cls.teacher_id === teacherId;
  }
  return true;
}

export interface StudentEnrollmentResponse {
  id: number;
  full_name: string;
  email: string;
  enrolled_at: string;
}

export interface SubjectResponse {
  id: number;
  name: string;
  class_id: number;
  created_at: string;
  updated_at: string;
}

export interface ClassCreatePayload {
  name: string;
  description?: string | null;
  semester_id?: number | null;
}

export interface ClassUpdatePayload {
  name?: string;
  description?: string | null;
  semester_id?: number | null;
}

export interface SemesterOption {
  id: number;
  name: string;
}

