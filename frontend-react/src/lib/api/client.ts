import { API_BASE } from "./endpoints";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

const TOKEN_STORAGE_KEY = "assignflow_token";

const EXCLUDED_AUTH_PATHS = new Set([
  "/api/auth/config",
  "/api/auth/login",
  "/api/auth/mfa/verify-login",
  "/api/auth/register",
  "/api/auth/logout",
  "/api/auth/me",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/activate",
  "/api/auth/tokens/validate",
]);

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: () => void): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

function isExcludedAuthEndpoint(url: string): boolean {
  try {
    const pathname = new URL(resolveApiUrl(url), "http://localhost").pathname;
    return EXCLUDED_AUTH_PATHS.has(pathname);
  } catch {
    return false;
  }
}

async function handleHttpError(
  response: Response,
  fallbackMessage: string,
  requestUrl: string
): Promise<never> {
  const errPayload = await response.json().catch(() => null);
  const message = formatFastApiError(errPayload, fallbackMessage);
  if (response.status === 401 && !isExcludedAuthEndpoint(requestUrl)) {
    try {
      unauthorizedHandler?.();
    } catch {
      // Preserve the original ApiError even if the unauthorized handler throws
    }
  }
  throw new ApiError(message, response.status, errPayload);
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function formatFastApiError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first === "object" && first !== null && "msg" in first) {
      return String((first as { msg: unknown }).msg);
    }
  }
  if (detail && typeof detail === "object" && "message" in detail) {
    return String((detail as { message: unknown }).message);
  }
  return fallback;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getStoredToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!headers.has("X-Requested-With")) {
    headers.set("X-Requested-With", "XMLHttpRequest");
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    await handleHttpError(response, `Request failed with HTTP ${response.status}`, url);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const normalized = url.startsWith("/") ? url : `/${url}`;
  return `${API_BASE}${normalized}`;
}

export async function downloadAuthenticatedFile(url: string, fallbackFilename: string): Promise<string> {
  const headers = new Headers();
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(resolveApiUrl(url), {
    method: "GET",
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    await handleHttpError(response, `Download failed with HTTP ${response.status}`, url);
  }

  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
  const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackFilename;

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  return filename;
}

export async function fetchAuthenticatedPreview(url: string): Promise<{
  objectUrl: string;
  contentType: string;
}> {
  const headers = new Headers();
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(resolveApiUrl(url), {
    method: "GET",
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    await handleHttpError(response, `Preview failed with HTTP ${response.status}`, url);
  }

  const blob = await response.blob();
  const contentType = response.headers.get("content-type") ?? blob.type;
  return {
    objectUrl: URL.createObjectURL(blob),
    contentType,
  };
}

