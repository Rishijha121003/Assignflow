export interface GradeDistribution {
  grade_a: number;
  grade_b: number;
  grade_c: number;
  grade_d: number;
  grade_f: number;
}

export interface UnitComparison {
  unit: number;
  assignment_title: string;
  title: string | null;
  max_marks: number;
  average_score: number | null;
  average_percentage: number | null;
  submission_count: number;
  released_count: number;
  graded_count: number | null;
}

export interface ClassOverviewResponse {
  class_id: number;
  class_name: string;
  subject: string;
  total_students: number;
  total_assignments: number;
  class_average: number | null;
  class_average_percentage: number | null;
  submission_compliance_rate: number;
  distribution: GradeDistribution;
  grade_distribution: Record<string, number> | null;
  unit_comparisons: UnitComparison[];
  pending_submissions_count: number;
  unreleased_grades_count: number;
}

export interface LeaderboardEntry {
  rank: number;
  display_name: string;
  percentage: number;
  units_completed: number;
  is_self: boolean;
}

export interface LeaderboardResponse {
  class_id: number;
  class_name: string;
  subject: string;
  total_participants: number;
  leaderboard: LeaderboardEntry[];
  is_public: boolean;
  my_rank: number | null;
  my_percentage: number | null;
  cohort_size: number | null;
}

export interface AtRiskStudent {
  student_id: number;
  student_name: string;
  student_email: string | null;
  provisional_percentage: number | null;
  missing_units_count: number;
  reason: string;
}

export interface TeacherAlertsResponse {
  class_id: number;
  class_name: string;
  at_risk_students: AtRiskStudent[];
  ungraded_count: number;
  unreleased_count: number;
  overdue_assignments: string[];
}

export interface StudentFeedbackItem {
  unit: number;
  assignment_title: string;
  grade: number | null;
  max_marks: number;
  feedback: string | null;
  is_late: boolean;
  status: string;
}

