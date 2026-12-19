export type AssignmentStatus = "active" | "draft" | "closed" | string;

export interface AssignmentResponse {
  id: number;
  title: string;
  subject: string;
  description: string | null;
  due_date: string;
  status: AssignmentStatus;
  class_id: number | null;
  class_name: string | null;
  semester_id: number | null;
  subject_id: number | null;
  assignment_type: string;
  max_marks: number;
  unit: number;
  grace_period_minutes: number;
  allow_late: boolean;
  late_penalty_percent: number;
  resubmission_policy: string;
  override_require_physical_sign: boolean | null;
  override_block_grading_until_verified: boolean | null;
  override_allow_late: boolean | null;
  override_grace_period_minutes: number | null;
  override_late_penalty_percent: number | null;
  override_resubmission_policy: string | null;
  created_at: string;
  updated_at: string;
  created_by_id: number | null;
  file_name: string | null;
  file_size: number | null;
  submission_count: number;
  total_students: number;
  has_attachment: boolean;
  download_url: string | null;
}

export interface ClassOption {
  id: number;
  name: string;
  description: string | null;
  join_code: string;
  teacher_id: number | null;
  teacher_name: string | null;
  semester_id: number | null;
  semester_name?: string | null;
  academic_unit_id?: number | null;
  student_count: number;
  assignment_count: number;
}

export interface SubmissionVersionResponse {
  id: number;
  submission_id: number;
  version_number: number;
  file_name: string;
  file_size: number;
  file_sha256: string | null;
  notes: string | null;
  submitted_at: string;
  original_is_late: boolean;
  is_late: boolean;
  late_minutes: number;
  download_url: string | null;
}

export interface SubmissionResponse {
  id: number;
  assignment_id: number;
  student_id: number;
  student_name: string | null;
  student_email: string | null;
  file_name: string;
  file_size: number;
  notes: string | null;
  submitted_at: string;
  is_late: boolean;
  grade: number | null;
  feedback: string | null;
  status: "submitted" | "graded" | "released" | string;
  submission_status: string;
  verification_status: string;
  grading_status: "UNGRADED" | "DRAFT" | "RELEASED" | string;
  active_version_id: number | null;
  published_grade_id: number | null;
  effective_score: number | null;
  feedback_tags: string | null;
  graded_at: string | null;
  released_at: string | null;
  max_marks: number | null;
  resubmission_allowed: boolean;
  resubmission_deadline: string | null;
  resubmission_note: string | null;
  attempt_number: number;
  versions: SubmissionVersionResponse[] | null;
  download_url: string | null;
  preview_url: string | null;
}

export interface StudentSubmissionListItem {
  id: number;
  assignment_id: number;
  assignment_title: string;
  class_name: string;
  student_id: number;
  file_name: string;
  file_size: number;
  notes: string | null;
  submitted_at: string;
  due_date: string | null;
  is_late: boolean;
  status: string;
  grade: number | null;
  feedback: string | null;
  graded_at: string | null;
  released_at: string | null;
  max_marks: number;
  resubmission_allowed: boolean;
  resubmission_deadline: string | null;
  resubmission_note: string | null;
  attempt_number: number;
  download_url: string | null;
  preview_url: string | null;
}

export interface EffectivePolicyResponse {
  assignment_id: number;
  require_physical_sign: boolean;
  block_grading_until_verified: boolean;
  allow_late: boolean;
  grace_period_minutes: number;
  late_penalty_percent: number;
  resubmission_policy: string;
}

export interface GradeSubmissionPayload {
  grade: number;
  feedback?: string | null;
  feedback_tags?: string | null;
  is_draft: boolean;
}

export interface ReleaseGradesResponse {
  released_count: number;
  message: string;
}

