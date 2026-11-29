export interface ClassResponse {
  id: number;
  name: string;
  description: string | null;
  join_code: string;
  teacher_id: number;
  teacher_name: string | null;
  semester_id: number | null;
  semester_name: string | null;
  student_count: number;
  assignment_count: number;
  created_at: string;
  updated_at: string;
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

