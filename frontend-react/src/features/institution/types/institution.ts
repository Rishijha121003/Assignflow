export type AcademicUnitType = "school" | "department";

export interface InstitutionResponse {
  id: number;
  name: string;
  code: string | null;
  is_singleton: boolean;
  created_at: string;
  updated_at: string;
}

export interface AcademicUnitResponse {
  id: number;
  institution_id: number;
  parent_unit_id: number | null;
  name: string;
  code: string | null;
  unit_type: AcademicUnitType | string;
  created_at: string;
  updated_at: string;
}

export interface InstitutionOverviewResponse {
  institution: InstitutionResponse | null;
  academic_units: AcademicUnitResponse[];
}

export interface AcademicUnitCreatePayload {
  name: string;
  code?: string | null;
  unit_type: "school" | "department";
  parent_unit_id?: number | null;
}

export interface AcademicUnitUpdatePayload {
  name?: string | null;
  code?: string | null;
}

export interface InstitutionalTeacherResponse {
  id: number;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  account_status?: "invited" | "pending_activation" | "active" | "suspended" | string;
  assigned_subject_count: number;
  created_at: string;
  invitation_token?: string | null;
  invitation_url?: string | null;
  invitation_expires_at?: string | null;
  invitation_email_sent?: boolean | null;
}

export interface TeacherCreatePayload {
  email: string;
  full_name: string;
  password?: string;
}

export interface TeacherInvitePayload {
  email: string;
  full_name: string;
}

export interface VerifiedStudentRecordResponse {
  id: number;
  email: string;
  roll_number: string | null;
  full_name: string | null;
  academic_unit_id: number;
  class_id: number | null;
  status: "pending" | "registered" | "revoked" | string;
  registered_user_id: number | null;
  created_at: string;
}

export interface VerifiedStudentCreatePayload {
  email: string;
  roll_number?: string | null;
  full_name?: string | null;
  class_id?: number | null;
}

export interface TeacherStatusUpdatePayload {
  is_active: boolean;
}

export interface InstitutionalSemesterResponse {
  id: number;
  name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: string;
  program: string | null;
  teacher_id: number | null;
  teacher_name: string | null;
  academic_unit_id: number | null;
  subject_count: number;
  student_count: number;
  assignment_count: number;
  submission_count: number;
  completion_rate: number;
  is_finalized: boolean;
  finalized_at: string | null;
  finalized_by_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface UnitSemesterCreatePayload {
  name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status?: "active" | "completed" | "archived";
  program?: string | null;
}

export interface InstitutionalClassResponse {
  id: number;
  name: string;
  description: string | null;
  join_code: string;
  teacher_id: number | null;
  teacher_name: string | null;
  semester_id: number | null;
  semester_name: string | null;
  academic_unit_id: number | null;
  student_count: number;
  assignment_count: number;
  created_at: string;
  updated_at: string;
}

export interface UnitClassCreatePayload {
  name: string;
  description?: string | null;
  semester_id?: number | null;
}

export interface UnitClassUpdatePayload {
  name?: string | null;
  description?: string | null;
  semester_id?: number | null;
  regenerate_join_code?: boolean;
}

export interface SubjectResponse {
  id: number;
  name: string;
  class_id: number;
  created_at: string;
  updated_at: string;
}

export interface UnitSubjectCreatePayload {
  name: string;
}

export interface UnitSubjectUpdatePayload {
  name: string;
}

export interface AssignSubjectTeacherPayload {
  teacher_id: number;
}

export interface ClassSubjectTeacherResponse {
  id: number;
  class_id: number;
  class_name: string | null;
  subject_id: number;
  subject_name: string | null;
  teacher_id: number;
  teacher_name: string | null;
  teacher_email: string | null;
  assigned_by_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface StudentEnrollmentResponse {
  id: number;
  full_name: string;
  email: string;
  enrolled_at: string;
}

export interface AdminEnrollStudentPayload {
  student_id?: number | null;
  email?: string | null;
}

export interface SecurityAuditLogResponse {
  id: number;
  event_type: string;
  outcome: "success" | "failure" | "denied" | string;
  actor_user_id: number | null;
  target_user_id: number | null;
  institution_id: number | null;
  academic_unit_id: number | null;
  ip_address: string | null;
  detail: string | null;
  created_at: string;
}

export interface SecurityAuditLogPageResponse {
  items: SecurityAuditLogResponse[];
  total: number;
  limit: number;
  offset: number;
}
