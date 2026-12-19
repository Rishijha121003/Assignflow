export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export const API_ENDPOINTS = {
  health: `${API_BASE}/api/health`,
  auth: {
    config: `${API_BASE}/api/auth/config`,
    login: `${API_BASE}/api/auth/login`,
    register: `${API_BASE}/api/auth/register`,
    logout: `${API_BASE}/api/auth/logout`,
    me: `${API_BASE}/api/auth/me`,
    changePassword: `${API_BASE}/api/auth/change-password`,
    forgotPassword: `${API_BASE}/api/auth/forgot-password`,
    resetPassword: `${API_BASE}/api/auth/reset-password`,
    activate: `${API_BASE}/api/auth/activate`,
    validateToken: (token: string, purpose: "invitation" | "password_reset") =>
      `${API_BASE}/api/auth/tokens/validate?token=${encodeURIComponent(token)}&purpose=${purpose}`,
    mfaVerifyLogin: `${API_BASE}/api/auth/mfa/verify-login`,
    mfaStatus: `${API_BASE}/api/auth/mfa/status`,
    mfaEnrollStart: `${API_BASE}/api/auth/mfa/enroll/start`,
    mfaEnrollConfirm: `${API_BASE}/api/auth/mfa/enroll/confirm`,
    mfaDisable: `${API_BASE}/api/auth/mfa/disable`,
    mfaRegenerateRecovery: `${API_BASE}/api/auth/mfa/recovery-codes/regenerate`,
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
  institution: {
    overview: `${API_BASE}/api/institution`,
    units: `${API_BASE}/api/institution/units`,
    unitDetail: (unitId: number) => `${API_BASE}/api/institution/units/${unitId}`,
    unitTeachers: (unitId: number, activeOnly = false) =>
      `${API_BASE}/api/institution/units/${unitId}/teachers${activeOnly ? "?active_only=true" : ""}`,
    unitTeacherInvite: (unitId: number) =>
      `${API_BASE}/api/institution/units/${unitId}/teachers/invite`,
    unitTeacherReinvite: (unitId: number, teacherId: number) =>
      `${API_BASE}/api/institution/units/${unitId}/teachers/${teacherId}/reinvite`,
    unitTeacherRevokeInvite: (unitId: number, teacherId: number) =>
      `${API_BASE}/api/institution/units/${unitId}/teachers/${teacherId}/revoke-invite`,
    unitTeacherStatus: (unitId: number, teacherId: number) =>
      `${API_BASE}/api/institution/units/${unitId}/teachers/${teacherId}/status`,
    unitStudentRoster: (unitId: number) =>
      `${API_BASE}/api/institution/units/${unitId}/student-roster`,
    unitStudentRosterDetail: (unitId: number, recordId: number) =>
      `${API_BASE}/api/institution/units/${unitId}/student-roster/${recordId}`,
    unitSemesters: (unitId: number) => `${API_BASE}/api/institution/units/${unitId}/semesters`,
    unitClasses: (unitId: number) => `${API_BASE}/api/institution/units/${unitId}/classes`,
    classDetail: (classId: number) => `${API_BASE}/api/institution/classes/${classId}`,
    classSubjects: (classId: number) => `${API_BASE}/api/institution/classes/${classId}/subjects`,
    classSubjectDetail: (classId: number, subjectId: number) =>
      `${API_BASE}/api/institution/classes/${classId}/subjects/${subjectId}`,
    classSubjectTeacher: (classId: number, subjectId: number) =>
      `${API_BASE}/api/institution/classes/${classId}/subjects/${subjectId}/teacher`,
    classStudents: (classId: number) => `${API_BASE}/api/institution/classes/${classId}/students`,
    classStudentDetail: (classId: number, studentId: number) =>
      `${API_BASE}/api/institution/classes/${classId}/students/${studentId}`,
    classTeacherAssignments: (classId: number) =>
      `${API_BASE}/api/institution/classes/${classId}/teacher-assignments`,
    teachingAssignments: `${API_BASE}/api/institution/teaching-assignments`,
    auditLogs: (limit = 50, offset = 0) =>
      `${API_BASE}/api/institution/audit-logs?limit=${limit}&offset=${offset}`,
  },
} as const;

