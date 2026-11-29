export type ResubmissionPolicy = "until_due" | "approval_only" | "disallowed" | string;

export interface ClassPolicyResponse {
  id: number;
  class_id: number;
  require_physical_sign: boolean;
  block_grading_until_verified: boolean;
  allow_late: boolean;
  grace_period_minutes: number;
  late_penalty_percent: number;
  resubmission_policy: ResubmissionPolicy;
  show_public_leaderboard: boolean;
  leaderboard_top_n: number;
  created_at: string;
  updated_at: string;
}

export interface ClassPolicyUpdate {
  require_physical_sign?: boolean;
  block_grading_until_verified?: boolean;
  allow_late?: boolean;
  grace_period_minutes?: number;
  late_penalty_percent?: number;
  resubmission_policy?: ResubmissionPolicy;
  show_public_leaderboard?: boolean;
  leaderboard_top_n?: number;
}

export const DEFAULT_CLASS_POLICY: ClassPolicyUpdate = {
  require_physical_sign: false,
  block_grading_until_verified: false,
  allow_late: true,
  grace_period_minutes: 0,
  late_penalty_percent: 0,
  resubmission_policy: "approval_only",
  show_public_leaderboard: false,
  leaderboard_top_n: 10,
};

