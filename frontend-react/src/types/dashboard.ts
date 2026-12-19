import type { UserRole } from "@/types/auth";

export interface DashboardUserSummary {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
}

export interface TeacherDashboardMetrics {
  total_assignments: number;
  active_assignments: number;
  total_students: number;
  pending_grading: number;
  graded_draft: number;
  released: number;
}

export interface TeacherRecentSubmission {
  id: number;
  student_name: string;
  student_email: string;
  assignment_title: string;
  class_name: string;
  submitted_at: string;
  relative_time: string;
  is_late: boolean;
  status: string;
  submission_status: string;
}

export interface TeacherSubmissionsOverview {
  ungraded: number;
  draft: number;
  released: number;
  graded: number;
  pending: number;
  late: number;
  total: number;
}

export interface TeacherClassItem {
  id: number;
  name: string;
  description: string;
  student_count: number;
  assignment_count: number;
  join_code: string;
  subjects?: string[];
}

export interface TeacherAssignedClassSubject {
  class_id: number;
  class_name: string;
  join_code: string;
  semester_id: number | null;
  academic_unit_id: number | null;
  subject_id: number;
  subject_name: string;
  student_count: number;
  assignment_count: number;
}

export interface TeacherUpcomingDeadline {
  id: number;
  title: string;
  class_name: string;
  due_date: string;
  days_left: number;
}

export interface TeacherGradingQueueItem {
  id: number;
  assignment_id: number;
  assignment_title: string;
  class_name: string;
  student_name: string;
  student_email: string;
  submitted_at: string;
  relative_time: string;
  status: string;
  is_late: boolean;
  needs_reevaluation: boolean;
}

export interface TeacherDashboardResponse {
  role: "teacher";
  user: DashboardUserSummary;
  metrics: TeacherDashboardMetrics;
  recent_submissions: TeacherRecentSubmission[];
  submissions_overview: TeacherSubmissionsOverview;
  my_classes: TeacherClassItem[];
  assigned_class_subjects?: TeacherAssignedClassSubject[];
  upcoming_deadlines: TeacherUpcomingDeadline[];
  grading_queue: TeacherGradingQueueItem[];
}

export interface StudentDashboardMetrics {
  total_assignments: number;
  pending: number;
  submitted: number;
  overdue: number;
  pending_review: number;
  released: number;
}

export interface StudentUpcomingAssignment {
  id: number;
  title: string;
  class_name: string;
  teacher_name: string;
  due_date: string;
  days_left: number;
}

export interface StudentSubmissionStatus {
  pending: number;
  submitted: number;
  overdue: number;
  pending_review: number;
  released: number;
  total: number;
}

export interface StudentRecentSubmission {
  id: number;
  assignment_id: number;
  assignment_title: string;
  class_name: string;
  submitted_at: string;
  is_late: boolean;
  status: "Released" | "Pending Review" | string;
  review_status: string;
  grade: number | null;
  max_marks: number;
  feedback: string | null;
  resubmission_allowed: boolean;
  resubmission_deadline: string | null;
  resubmission_note: string | null;
  attempt_number: number;
}

export interface StudentClassItem {
  id: number;
  name: string;
  description: string;
  teacher_name: string;
}

export interface StudentDashboardResponse {
  role: "student";
  user: DashboardUserSummary;
  metrics: StudentDashboardMetrics;
  upcoming_assignments: StudentUpcomingAssignment[];
  submission_status: StudentSubmissionStatus;
  recently_submitted: StudentRecentSubmission[];
  my_classes: StudentClassItem[];
}

export type DashboardResponse = TeacherDashboardResponse | StudentDashboardResponse;

