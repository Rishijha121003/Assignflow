export type UserRole = "admin" | "teacher" | "student";

export type AccountStatus = "invited" | "pending_activation" | "active" | "suspended";

export interface UserResponse {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  account_status?: AccountStatus | string;
  mfa_enabled?: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token?: string | null;
  token_type: string;
  user?: UserResponse | null;
  mfa_required?: boolean;
  mfa_challenge_token?: string | null;
  mfa_expires_in_seconds?: number | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
  role?: "student";
  roll_number?: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  new_password: string;
}

export interface ActivateAccountPayload {
  token: string;
  email: string;
  password: string;
  full_name?: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface MFAVerifyLoginPayload {
  challenge_token: string;
  code: string;
}

export interface MFAStatusResponse {
  enabled: boolean;
  enrolled_at: string | null;
  recovery_codes_remaining: number;
}

export interface MFAEnrollStartResponse {
  secret: string;
  otpauth_uri: string;
  issuer: string;
}

export interface MFAEnrollConfirmResponse {
  message: string;
  recovery_codes: string[];
}

export interface AuthMessageResponse {
  message: string;
}

export interface AuthConfigResponse {
  institutional_mode: boolean;
  teacher_self_registration_enabled: boolean;
  student_verification_required: boolean;
  smtp_configured: boolean;
}

export interface TokenValidationResponse {
  valid: boolean;
  purpose: "invitation" | "password_reset";
  message: string;
}
