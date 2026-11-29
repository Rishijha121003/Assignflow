export interface SemesterReportSummary {
  total_students: number;
  total_assignments: number;
  average_score: number;
  average_score_label: string;
  completion_rate: number;
  completion_rate_label: string;
  is_finalized: boolean;
  finalized_at: string | null;
  has_incomplete_assessments: boolean;
  status_label: string;
}

export interface SemesterSubjectPerformance {
  subject_id: number;
  subject_name: string;
  class_average: number;
  highest_score: number;
  student_count: number;
  assignment_count: number;
}

export interface SemesterTopStudent {
  rank: number;
  student_id: number;
  student_name: string;
  overall_percentage: number;
  overall_percentage_label: string;
  subjects_count: number;
  status: string;
}

export interface SemesterReportResponse {
  semester: {
    id: number;
    name: string;
    academic_year: string;
    program: string;
  };
  summary: SemesterReportSummary;
  subject_performances: SemesterSubjectPerformance[];
  top_students: SemesterTopStudent[];
}

