export type VerificationStatus = "NOT_REQUIRED" | "PENDING" | "VERIFIED" | string;
export type VerificationType = "lab_notebook" | "physical_file" | "viva" | "hardware_demo";

export interface QuickSignItem {
  submission_id: number;
  assignment_id: number;
  assignment_title: string;
  student_id: number;
  student_name: string;
  student_email: string;
  attempt_number: number;
  submitted_at: string;
  is_late: boolean;
  verification_status: VerificationStatus;
  grading_status: "UNGRADED" | "DRAFT" | "RELEASED" | string;
  effective_score: number | null;
  last_verified_at: string | null;
  last_verifier_name: string | null;
}

export interface VerificationEventResponse {
  id: number;
  submission_id: number;
  submission_version_id: number;
  verifier_id: number;
  verifier_name: string | null;
  event_type: "VERIFY" | "REVOKE" | string;
  verification_type: string;
  reason: string | null;
  created_at: string;
}

