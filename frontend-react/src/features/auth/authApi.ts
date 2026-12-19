import { apiFetch, setStoredToken } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  ActivateAccountPayload,
  AuthConfigResponse,
  AuthMessageResponse,
  ChangePasswordPayload,
  ForgotPasswordPayload,
  LoginPayload,
  MFAEnrollConfirmResponse,
  MFAEnrollStartResponse,
  MFAStatusResponse,
  MFAVerifyLoginPayload,
  RegisterPayload,
  ResetPasswordPayload,
  TokenResponse,
  TokenValidationResponse,
  UserResponse,
} from "@/types/auth";

export class MfaChallengeRequiredError extends Error {
  challengeToken: string;
  expiresInSeconds: number;

  constructor(challengeToken: string, expiresInSeconds: number) {
    super("Multi-factor authentication required.");
    this.name = "MfaChallengeRequiredError";
    this.challengeToken = challengeToken;
    this.expiresInSeconds = expiresInSeconds;
  }
}

export async function fetchAuthConfig(): Promise<AuthConfigResponse> {
  return apiFetch<AuthConfigResponse>(API_ENDPOINTS.auth.config, { method: "GET" });
}

export async function fetchCurrentUser(): Promise<UserResponse> {
  return apiFetch<UserResponse>(API_ENDPOINTS.auth.me, { method: "GET" });
}

export async function loginWithCredentials(payload: LoginPayload): Promise<TokenResponse> {
  const res = await apiFetch<TokenResponse>(API_ENDPOINTS.auth.login, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (res.mfa_required && res.mfa_challenge_token) {
    return res;
  }
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function verifyMfaLogin(payload: MFAVerifyLoginPayload): Promise<TokenResponse> {
  const res = await apiFetch<TokenResponse>(API_ENDPOINTS.auth.mfaVerifyLogin, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function fetchMfaStatus(): Promise<MFAStatusResponse> {
  return apiFetch<MFAStatusResponse>(API_ENDPOINTS.auth.mfaStatus, { method: "GET" });
}

export async function startMfaEnrollment(currentPassword: string): Promise<MFAEnrollStartResponse> {
  return apiFetch<MFAEnrollStartResponse>(API_ENDPOINTS.auth.mfaEnrollStart, {
    method: "POST",
    body: JSON.stringify({ current_password: currentPassword }),
  });
}

export async function confirmMfaEnrollment(code: string): Promise<MFAEnrollConfirmResponse> {
  return apiFetch<MFAEnrollConfirmResponse>(API_ENDPOINTS.auth.mfaEnrollConfirm, {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function regenerateMfaRecoveryCodes(
  currentPassword: string,
  code: string
): Promise<MFAEnrollConfirmResponse> {
  return apiFetch<MFAEnrollConfirmResponse>(API_ENDPOINTS.auth.mfaRegenerateRecovery, {
    method: "POST",
    body: JSON.stringify({ current_password: currentPassword, code }),
  });
}

export async function disableMfa(currentPassword: string, code: string): Promise<TokenResponse> {
  const res = await apiFetch<TokenResponse>(API_ENDPOINTS.auth.mfaDisable, {
    method: "POST",
    body: JSON.stringify({ current_password: currentPassword, code }),
  });
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function registerAccount(payload: RegisterPayload): Promise<TokenResponse> {
  const res = await apiFetch<TokenResponse>(API_ENDPOINTS.auth.register, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiFetch<{ message: string }>(API_ENDPOINTS.auth.logout, {
      method: "POST",
    });
  } finally {
    setStoredToken(null);
  }
}

export async function requestPasswordReset(
  payload: ForgotPasswordPayload
): Promise<AuthMessageResponse> {
  return apiFetch<AuthMessageResponse>(API_ENDPOINTS.auth.forgotPassword, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function validateAuthToken(
  token: string,
  purpose: "invitation" | "password_reset"
): Promise<TokenValidationResponse> {
  return apiFetch<TokenValidationResponse>(API_ENDPOINTS.auth.validateToken(token, purpose), {
    method: "GET",
  });
}

export async function confirmPasswordReset(
  payload: ResetPasswordPayload
): Promise<AuthMessageResponse> {
  return apiFetch<AuthMessageResponse>(API_ENDPOINTS.auth.resetPassword, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function activateAccount(
  payload: ActivateAccountPayload
): Promise<AuthMessageResponse> {
  return apiFetch<AuthMessageResponse>(API_ENDPOINTS.auth.activate, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function changePassword(
  payload: ChangePasswordPayload
): Promise<TokenResponse> {
  const res = await apiFetch<TokenResponse>(API_ENDPOINTS.auth.changePassword, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}
