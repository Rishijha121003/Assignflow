export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export const API_ENDPOINTS = {
  health: `${API_BASE}/api/health`,
  auth: {
    login: `${API_BASE}/api/auth/login`,
    register: `${API_BASE}/api/auth/register`,
    logout: `${API_BASE}/api/auth/logout`,
    me: `${API_BASE}/api/auth/me`,
  },
  dashboard: `${API_BASE}/api/dashboard`,
  classes: {
    list: `${API_BASE}/api/classes`,
    join: `${API_BASE}/api/classes/join`,
    detail: (classId: number) => `${API_BASE}/api/classes/${classId}`,
    policy: (classId: number) => `${API_BASE}/api/classes/${classId}/policy`,
    quickSignGrid: (classId: number) => `${API_BASE}/api/classes/${classId}/quick-sign-grid`,
    resources: (classId: number) => `${API_BASE}/api/classes/${classId}/resources`,
  },
  assignments: {
    list: `${API_BASE}/api/assignments`,
    detail: (id: number) => `${API_BASE}/api/assignments/${id}`,
    effectivePolicy: (id: number) => `${API_BASE}/api/assignments/${id}/effective-policy`,
    submissions: (id: number) => `${API_BASE}/api/assignments/${id}/submissions`,
    exportCsv: (id: number) => `${API_BASE}/api/assignments/${id}/export/csv`,
    exportZip: (id: number) => `${API_BASE}/api/assignments/${id}/export/zip`,
  },
  submissions: {
    list: `${API_BASE}/api/submissions`,
    verify: (id: number) => `${API_BASE}/api/submissions/${id}/verify`,
    revokeVerification: (id: number) => `${API_BASE}/api/submissions/${id}/verify/revoke`,
    verifyBulk: `${API_BASE}/api/submissions/verify-bulk`,
    verificationHistory: (id: number) => `${API_BASE}/api/submissions/${id}/verification-history`,
    grade: (id: number) => `${API_BASE}/api/submissions/${id}/grade`,
  },
  analytics: {
    leaderboard: (classId: number, subject: string) =>
      `${API_BASE}/api/analytics/classes/${classId}/subjects/${encodeURIComponent(subject)}/leaderboard`,
  },
  notifications: {
    list: `${API_BASE}/api/notifications`,
    readAll: `${API_BASE}/api/notifications/read-all`,
    markRead: (id: number) => `${API_BASE}/api/notifications/${id}/read`,
  },
  semesters: {
    list: `${API_BASE}/api/semesters`,
  },
} as const;

