export type SemesterStatus = "active" | "completed" | "archived" | string;

export interface SemesterResponse {
  id: number;
  name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: SemesterStatus;
  program: string | null;
  teacher_id: number | null;
  teacher_name: string | null;
  academic_unit_id?: number | null;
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

export interface SemesterSubjectSummary {
  id: number;
  name: string;
  description: string | null;
  join_code: string;
  assignments_count: number;
  students_count: number;
  submission_rate: number;
  submission_rate_label: string;
}

export interface SemesterDashboardStats {
  subject_count: number;
  assignment_count: number;
  submission_count: number;
  completion_rate: number;
  completion_rate_label: string;
}

export interface SemesterRecentSubmission {
  id: number;
  student_name: string;
  student_email: string;
  assignment_title: string;
  class_name: string;
  status: string;
  relative_time: string;
  is_late: boolean;
}

export interface SemesterUpcomingDeadline {
  id: number;
  title: string;
  class_name: string;
  due_date: string;
  days_left: number;
  badge_label: string;
  badge_urgency: string;
}

export interface SemesterDashboardResponse {
  selected_semester: SemesterResponse;
  available_semesters: SemesterResponse[];
  statistics: SemesterDashboardStats;
  subjects: SemesterSubjectSummary[];
  recent_submissions: SemesterRecentSubmission[];
  upcoming_deadlines: SemesterUpcomingDeadline[];
}

/**
 * Identifies an institutional semester using the explicit `academic_unit_id` indicator
 * from the backend schema rather than relying on `teacher_id === null` alone.
 */
export function isInstitutionalSemester(
  semester: Pick<SemesterResponse, "academic_unit_id"> | null | undefined
): boolean {
  return Boolean(
    semester &&
      semester.academic_unit_id !== null &&
      semester.academic_unit_id !== undefined
  );
}

/**
 * Determines whether the current Teacher can mutate a semester (edit, archive,
 * finalize, or delete). Institutional semesters and unowned semesters fail closed.
 */
export function canTeacherManageSemester(
  semester: Partial<Pick<SemesterResponse, "academic_unit_id" | "teacher_id">> | null | undefined,
  teacherId?: number
): boolean {
  if (!semester || isInstitutionalSemester(semester)) {
    return false;
  }
  if (semester.teacher_id === null || semester.teacher_id === undefined) {
    return false;
  }
  if (teacherId !== undefined) {
    return semester.teacher_id === teacherId;
  }
  return true;
}

export interface SemesterCreatePayload {
  name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: "active" | "completed" | "archived";
  program?: string;
}

export type SemesterUpdatePayload = Partial<SemesterCreatePayload>;

