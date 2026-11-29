import { apiFetch, setStoredToken } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { LoginPayload, RegisterPayload, TokenResponse, UserResponse } from "@/types/auth";

export async function fetchCurrentUser(): Promise<UserResponse> {
  return apiFetch<UserResponse>(API_ENDPOINTS.auth.me, { method: "GET" });
}

export async function loginWithCredentials(payload: LoginPayload): Promise<TokenResponse> {
  const res = await apiFetch<TokenResponse>(API_ENDPOINTS.auth.login, {
    method: "POST",
    body: JSON.stringify(payload),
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

