export type SemesterStatus = "active" | "completed" | "archived" | string;

export interface SemesterResponse {
  id: number;
  name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: SemesterStatus;
  program: string | null;
  teacher_id: number;
  teacher_name: string | null;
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

export interface SemesterCreatePayload {
  name: string;
  academic_year: string;
  start_date: string;
  end_date: string;
  status: "active" | "completed" | "archived";
  program?: string;
}

export type SemesterUpdatePayload = Partial<SemesterCreatePayload>;

