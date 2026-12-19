export interface GlobalSubmissionItem {
  id: number;
  assignment_id: number;
  assignment_title: string;
  class_name: string;
  student_id: number;
  student_name: string;
  student_email: string;
  file_name: string;
  file_size: number;
  notes: string | null;
  submitted_at: string;
  due_date: string | null;
  is_late: boolean;
  status: "submitted" | "graded" | "released" | string;
  grading_status?: "UNGRADED" | "DRAFT" | "RELEASED" | string | null;
  grade: number | null;
  feedback: string | null;
  graded_at: string | null;
  released_at: string | null;
  max_marks: number;
  resubmission_allowed: boolean;
  resubmission_deadline: string | null;
  resubmission_note: string | null;
  attempt_number: number;
  reevaluation_reason: string | null;
  reevaluation_id: number | null;
  download_url: string | null;
  preview_url: string | null;
}

export type BulkReleaseResult = {
  releasedCount: number;
  failedAssignments: {
    assignmentId: number;
    assignmentTitle: string;
    message: string;
    status?: number;
  }[];
  revoked: boolean;
};
