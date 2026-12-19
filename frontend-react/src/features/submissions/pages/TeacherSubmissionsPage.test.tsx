import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, type ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "@/features/auth/useAuth";
import { institutionKeys } from "@/features/institution/hooks/useInstitution";
import * as apiClient from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import type { AssignmentResponse, ClassOption, SubmissionResponse, SubmissionVersionResponse } from "@/features/assignments/types/assignment";
import type { UserResponse } from "@/types/auth";
import {
  useBulkReleaseSubmissions,
  useGradeSubmission,
  useReleaseSingleSubmission,
  useSubmissionDetail,
} from "../hooks/useSubmissions";
import type { GlobalSubmissionItem } from "../types/submission";
import { SubmissionsPage } from "./SubmissionsPage";
import { TeacherSubmissionsPage } from "./TeacherSubmissionsPage";

function LocationDisplay() {
  const loc = useLocation();
  return <div data-testid="location-display">{loc.pathname + loc.search}</div>;
}

function makeUser(overrides: Partial<UserResponse>): UserResponse {
  return {
    id: 1,
    email: "teacher1@college.edu",
    full_name: "Prof. Ada",
    role: "teacher",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function createAuthValue(user: UserResponse) {
  return {
    status: "authenticated" as const,
    user,
    sessionExpired: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(),
  };
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function createHookWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("TeacherSubmissionsPage & Submissions End-to-End Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("initializes class_id and assignment_id deep links, syncs URL changes, and warns on invalid/unauthorized IDs", async () => {
    const user = userEvent.setup();
    const teacher = makeUser({ id: 7, email: "ada@college.edu", full_name: "Prof. Ada", role: "teacher" });
    const qc = createTestQueryClient();

    const classes: ClassOption[] = [
      {
        id: 101,
        name: "CS-A",
        description: null,
        join_code: "CSA101",
        teacher_id: null,
        teacher_name: null,
        semester_id: 1,
        academic_unit_id: 2,
        student_count: 20,
        assignment_count: 2,
      },
      {
        id: 102,
        name: "CS-B",
        description: null,
        join_code: "CSB102",
        teacher_id: null,
        teacher_name: null,
        semester_id: 1,
        academic_unit_id: 2,
        student_count: 18,
        assignment_count: 1,
      },
    ];

    const assignments: AssignmentResponse[] = [
      {
        id: 201,
        title: "OS Lab 2",
        subject: "Operating Systems",
        description: null,
        due_date: "2026-12-10T12:00:00Z",
        status: "active",
        class_id: 101,
        class_name: "CS-A",
        semester_id: 1,
        subject_id: 501,
        assignment_type: "Lab",
        max_marks: 50,
        unit: 1,
        grace_period_minutes: 0,
        allow_late: true,
        late_penalty_percent: 0,
        resubmission_policy: "approval_only",
        override_require_physical_sign: null,
        override_block_grading_until_verified: null,
        override_allow_late: null,
        override_grace_period_minutes: null,
        override_late_penalty_percent: null,
        override_resubmission_policy: null,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
        created_by_id: 7,
        file_name: null,
        file_size: null,
        submission_count: 1,
        total_students: 20,
        has_attachment: false,
        download_url: null,
      },
      {
        id: 202,
        title: "DBMS Project",
        subject: "DBMS",
        description: null,
        due_date: "2026-12-12T12:00:00Z",
        status: "active",
        class_id: 102,
        class_name: "CS-B",
        semester_id: 1,
        subject_id: 502,
        assignment_type: "Project",
        max_marks: 100,
        unit: 2,
        grace_period_minutes: 0,
        allow_late: true,
        late_penalty_percent: 0,
        resubmission_policy: "approval_only",
        override_require_physical_sign: null,
        override_block_grading_until_verified: null,
        override_allow_late: null,
        override_grace_period_minutes: null,
        override_late_penalty_percent: null,
        override_resubmission_policy: null,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
        created_by_id: 7,
        file_name: null,
        file_size: null,
        submission_count: 1,
        total_students: 18,
        has_attachment: false,
        download_url: null,
      },
    ];

    const submissions: GlobalSubmissionItem[] = [
      {
        id: 21,
        assignment_id: 201,
        assignment_title: "OS Lab 2",
        class_name: "CS-A",
        student_id: 301,
        student_name: "Priya Nair",
        student_email: "priya@college.edu",
        file_name: "os_lab_2.pdf",
        file_size: 2048,
        notes: null,
        submitted_at: "2026-11-15T10:00:00Z",
        due_date: "2026-12-10T12:00:00Z",
        is_late: false,
        status: "submitted",
        grading_status: "UNGRADED",
        grade: null,
        feedback: null,
        graded_at: null,
        released_at: null,
        max_marks: 50,
        resubmission_allowed: false,
        resubmission_deadline: null,
        resubmission_note: null,
        attempt_number: 1,
        reevaluation_reason: null,
        reevaluation_id: 9,
        preview_url: "/api/assignments/201/submissions/21/preview",
        download_url: "/api/assignments/201/submissions/21/download",
      },
      {
        id: 22,
        assignment_id: 202,
        assignment_title: "DBMS Project",
        class_name: "CS-B",
        student_id: 302,
        student_name: "Rohan Das",
        student_email: "rohan@college.edu",
        file_name: "code.zip",
        file_size: 4096,
        notes: null,
        submitted_at: "2026-11-15T11:00:00Z",
        due_date: "2026-12-12T12:00:00Z",
        is_late: false,
        status: "submitted",
        grading_status: "UNGRADED",
        grade: null,
        feedback: null,
        graded_at: null,
        released_at: null,
        max_marks: 100,
        resubmission_allowed: false,
        resubmission_deadline: null,
        resubmission_note: null,
        attempt_number: 1,
        reevaluation_reason: null,
        reevaluation_id: null,
        preview_url: "/api/assignments/202/submissions/22/preview",
        download_url: "/api/assignments/202/submissions/22/download",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/api/submissions")) return jsonResponse(submissions);
      if (url.endsWith("/api/assignments")) return jsonResponse(assignments);
      if (url.endsWith("/api/classes")) return jsonResponse(classes);
      if (url.endsWith("/api/institution/teaching-assignments")) return jsonResponse([]);
      return jsonResponse({ detail: "Not found" }, 404);
    });

    // 1. Valid assignment_id deep link
    const firstRender = render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={createAuthValue(teacher)}>
          <MemoryRouter initialEntries={["/submissions?assignment_id=201"]}>
            <Routes>
              <Route
                path="/submissions"
                element={
                  <>
                    <TeacherSubmissionsPage />
                    <LocationDisplay />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    expect(await screen.findAllByText("Priya Nair")).not.toHaveLength(0);
    expect(screen.queryByText("Rohan Das")).not.toBeInTheDocument();

    // Syncs URL when switching class filter
    await user.selectOptions(screen.getByLabelText("Filter by assignment"), "all");
    await waitFor(() => {
      expect(screen.getByTestId("location-display")).toHaveTextContent("/submissions");
    });
    expect(screen.getAllByText("Rohan Das").length).toBeGreaterThanOrEqual(1);

    await user.selectOptions(screen.getByLabelText("Filter by class"), "102");
    await waitFor(() => {
      expect(screen.getByTestId("location-display")).toHaveTextContent("/submissions?class_id=102");
    });
    expect(screen.queryByText("Priya Nair")).not.toBeInTheDocument();
    expect(screen.getAllByText("Rohan Das").length).toBeGreaterThanOrEqual(1);

    firstRender.unmount();

    // 2. Unauthorized assignment_id in URL triggers warning and never exposes unauthorized assignment
    const qc2 = createTestQueryClient();
    render(
      <QueryClientProvider client={qc2}>
        <AuthContext.Provider value={createAuthValue(teacher)}>
          <MemoryRouter initialEntries={["/submissions?class_id=999&assignment_id=888"]}>
            <Routes>
              <Route path="/submissions" element={<TeacherSubmissionsPage />} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/requested class filter is invalid, deleted, or no longer assigned/i);
    expect(alert).toHaveTextContent(/requested assignment filter is invalid, deleted, or no longer authorized/i);
    expect(screen.getByLabelText("Filter by assignment")).toHaveValue("all");
    expect(screen.getByLabelText("Filter by class")).toHaveValue("all");
  });

  it("enforces FilePreviewDialog preview gating on mobile & desktop cards and opens authenticated preview", async () => {
    const user = userEvent.setup();
    const teacher = makeUser({ id: 7, role: "teacher" });
    const qc = createTestQueryClient();

    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(apiClient, "fetchAuthenticatedPreview").mockResolvedValueOnce({
      objectUrl: "blob:submission-preview",
      contentType: "application/pdf",
    });

    const submissions: GlobalSubmissionItem[] = [
      {
        id: 21,
        assignment_id: 1,
        assignment_title: "OS Lab 2",
        class_name: "CS-B",
        student_id: 301,
        student_name: "Priya Nair",
        student_email: "priya@college.edu",
        file_name: "os_lab_2.pdf",
        file_size: 1024,
        notes: null,
        submitted_at: "2026-11-15T10:00:00Z",
        due_date: null,
        is_late: false,
        status: "submitted",
        grading_status: "UNGRADED",
        grade: null,
        feedback: null,
        graded_at: null,
        released_at: null,
        max_marks: 50,
        resubmission_allowed: false,
        resubmission_deadline: null,
        resubmission_note: null,
        attempt_number: 1,
        reevaluation_reason: null,
        reevaluation_id: 9,
        preview_url: "/api/assignments/1/submissions/21/preview",
        download_url: "/api/assignments/1/submissions/21/download",
      },
      {
        id: 22,
        assignment_id: 1,
        assignment_title: "OS Lab 2",
        class_name: "CS-B",
        student_id: 302,
        student_name: "Rohan Das",
        student_email: "rohan@college.edu",
        file_name: "code.zip",
        file_size: 2048,
        notes: null,
        submitted_at: "2026-11-15T11:00:00Z",
        due_date: null,
        is_late: false,
        status: "submitted",
        grading_status: "UNGRADED",
        grade: null,
        feedback: null,
        graded_at: null,
        released_at: null,
        max_marks: 50,
        resubmission_allowed: false,
        resubmission_deadline: null,
        resubmission_note: null,
        attempt_number: 1,
        reevaluation_reason: null,
        reevaluation_id: null,
        preview_url: "/api/assignments/1/submissions/22/preview",
        download_url: "/api/assignments/1/submissions/22/download",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/api/submissions")) return jsonResponse(submissions);
      if (url.endsWith("/api/assignments")) {
        return jsonResponse([
          {
            id: 1,
            title: "OS Lab 2",
            subject: "OS",
            description: null,
            due_date: "2026-12-10T12:00:00Z",
            status: "active",
            class_id: 101,
            class_name: "CS-B",
            semester_id: 1,
            subject_id: null,
            assignment_type: "Lab",
            max_marks: 50,
            unit: 1,
            grace_period_minutes: 0,
            allow_late: true,
            late_penalty_percent: 0,
            resubmission_policy: "approval_only",
            override_require_physical_sign: null,
            override_block_grading_until_verified: null,
            override_allow_late: null,
            override_grace_period_minutes: null,
            override_late_penalty_percent: null,
            override_resubmission_policy: null,
            created_at: "2026-11-01T00:00:00Z",
            updated_at: "2026-11-01T00:00:00Z",
            created_by_id: 7,
            file_name: null,
            file_size: null,
            submission_count: 2,
            total_students: 20,
            has_attachment: false,
            download_url: null,
          },
        ]);
      }
      if (url.endsWith("/api/classes")) return jsonResponse([]);
      if (url.endsWith("/api/institution/teaching-assignments")) return jsonResponse([]);
      return jsonResponse({ detail: "Not found" }, 404);
    });

    render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={createAuthValue(teacher)}>
          <MemoryRouter initialEntries={["/submissions"]}>
            <TeacherSubmissionsPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    const previewButtons = await screen.findAllByRole("button", { name: /^preview$/i });
    expect(previewButtons).toHaveLength(1);
    const desktopPreviewBtn = screen.getByRole("button", { name: "Preview os_lab_2.pdf" });
    expect(desktopPreviewBtn).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Preview code.zip" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Re-eval").length).toBeGreaterThanOrEqual(1);

    await user.click(previewButtons[0]);
    expect(await screen.findByTitle("os_lab_2.pdf")).toHaveAttribute(
      "src",
      "blob:submission-preview"
    );
  });

  it("invalidates submissions, assignment-classes, teachingAssignments, and dashboard caches on 403/404 revocation", async () => {
    const qc = createTestQueryClient();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Access denied: reassigned away." }, 403)
    );

    const gradeHook = renderHook(() => useGradeSubmission(), {
      wrapper: createHookWrapper(qc),
    });
    await act(async () => {
      await expect(
        gradeHook.result.current.mutateAsync({
          assignmentId: 201,
          submissionId: 21,
          payload: { grade: 40, feedback: "Good", is_draft: true },
        })
      ).rejects.toBeInstanceOf(ApiError);
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey);
    expect(invalidatedKeys).toEqual(
      expect.arrayContaining([
        ["global-submissions"],
        ["submissions"],
        ["assignments"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
        ["assignment-submissions", 201],
        ["submission-detail", 21],
      ])
    );

    invalidateSpy.mockClear();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Submission not found." }, 404)
    );
    const detailHook = renderHook(() => useSubmissionDetail(99, true, 7), {
      wrapper: createHookWrapper(qc),
    });
    await waitFor(() => expect(detailHook.result.current.isError).toBe(true));
    expect(invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey)).toEqual(
      expect.arrayContaining([
        ["global-submissions"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
      ])
    );

    invalidateSpy.mockClear();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Forbidden" }, 403)
    );
    const releaseHook = renderHook(() => useReleaseSingleSubmission(), {
      wrapper: createHookWrapper(qc),
    });
    await act(async () => {
      await expect(
        releaseHook.result.current.mutateAsync({ assignmentId: 201, submissionId: 21 })
      ).rejects.toBeInstanceOf(ApiError);
    });
    expect(invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey)).toEqual(
      expect.arrayContaining([
        ["global-submissions"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
      ])
    );

    invalidateSpy.mockClear();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Forbidden" }, 403)
    );
    const bulkHook = renderHook(() => useBulkReleaseSubmissions(), {
      wrapper: createHookWrapper(qc),
    });
    await act(async () => {
      await expect(
        bulkHook.result.current.mutateAsync({ assignmentId: 201, submissionIds: [21] })
      ).rejects.toBeInstanceOf(ApiError);
    });
    expect(invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey)).toEqual(
      expect.arrayContaining([
        ["global-submissions"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
      ])
    );
  });

  it("executes mocked-API E2E workflow: Teacher -> Assignment -> Student Submission -> Inspect/Versions -> Draft Grade -> Individual & Bulk Release -> Student Visibility -> Reassignment Revocation -> New Teacher Access", async () => {
    const user = userEvent.setup();
    const teacherA = makeUser({ id: 7, email: "ada@college.edu", full_name: "Prof. Ada", role: "teacher" });
    const teacherB = makeUser({ id: 8, email: "grace@college.edu", full_name: "Prof. Grace", role: "teacher" });
    const student = makeUser({ id: 301, email: "priya@college.edu", full_name: "Priya Nair", role: "student" });

    // Shared stateful mock backend representing Class 101 / Subject 501 / Assignment 201
    let currentOwnerId = 7;
    const classes: ClassOption[] = [
      {
        id: 101,
        name: "CS-A",
        description: null,
        join_code: "CSA101",
        teacher_id: null,
        teacher_name: null,
        semester_id: 1,
        academic_unit_id: 2,
        student_count: 25,
        assignment_count: 1,
      },
    ];
    const assignments: AssignmentResponse[] = [
      {
        id: 201,
        title: "Compilers Lab 1",
        subject: "Compilers",
        description: "Build a lexer",
        due_date: "2026-12-20T12:00:00Z",
        status: "active",
        class_id: 101,
        class_name: "CS-A",
        semester_id: 1,
        subject_id: 501,
        assignment_type: "Lab",
        max_marks: 50,
        unit: 1,
        grace_period_minutes: 0,
        allow_late: true,
        late_penalty_percent: 0,
        resubmission_policy: "approval_only",
        override_require_physical_sign: null,
        override_block_grading_until_verified: null,
        override_allow_late: null,
        override_grace_period_minutes: null,
        override_late_penalty_percent: null,
        override_resubmission_policy: null,
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
        created_by_id: 7,
        file_name: null,
        file_size: null,
        submission_count: 2,
        total_students: 25,
        has_attachment: false,
        download_url: null,
      },
    ];

    const subStore: Record<
      number,
      {
        id: number;
        assignment_id: number;
        student_id: number;
        student_name: string;
        student_email: string;
        file_name: string;
        file_size: number;
        notes: string | null;
        submitted_at: string;
        status: "submitted" | "graded" | "released";
        grading_status: "UNGRADED" | "DRAFT" | "RELEASED";
        grade: number | null;
        feedback: string | null;
        attempt_number: number;
        versions: SubmissionVersionResponse[];
      }
    > = {
      21: {
        id: 21,
        assignment_id: 201,
        student_id: 301,
        student_name: "Priya Nair",
        student_email: "priya@college.edu",
        file_name: "lexer_v2.pdf",
        file_size: 2048,
        notes: "Updated lexer rules",
        submitted_at: "2026-11-15T10:00:00Z",
        status: "submitted",
        grading_status: "UNGRADED",
        grade: null,
        feedback: null,
        attempt_number: 2,
        versions: [
          {
            id: 1002,
            submission_id: 21,
            version_number: 2,
            file_name: "lexer_v2.pdf",
            file_size: 2048,
            file_sha256: "abc",
            notes: "Updated lexer rules",
            submitted_at: "2026-11-15T10:00:00Z",
            original_is_late: false,
            is_late: false,
            late_minutes: 0,
            download_url: "/api/submissions/versions/1002/download",
          },
          {
            id: 1001,
            submission_id: 21,
            version_number: 1,
            file_name: "lexer_v1.pdf",
            file_size: 1024,
            file_sha256: "def",
            notes: "Initial draft",
            submitted_at: "2026-11-14T10:00:00Z",
            original_is_late: false,
            is_late: false,
            late_minutes: 0,
            download_url: "/api/submissions/versions/1001/download",
          },
        ],
      },
      22: {
        id: 22,
        assignment_id: 201,
        student_id: 302,
        student_name: "Rohan Das",
        student_email: "rohan@college.edu",
        file_name: "rohan_lexer.pdf",
        file_size: 3072,
        notes: null,
        submitted_at: "2026-11-15T11:00:00Z",
        status: "submitted",
        grading_status: "UNGRADED",
        grade: null,
        feedback: null,
        attempt_number: 1,
        versions: [
          {
            id: 1003,
            submission_id: 22,
            version_number: 1,
            file_name: "rohan_lexer.pdf",
            file_size: 3072,
            file_sha256: "ghi",
            notes: null,
            submitted_at: "2026-11-15T11:00:00Z",
            original_is_late: false,
            is_late: false,
            late_minutes: 0,
            download_url: "/api/submissions/versions/1003/download",
          },
        ],
      },
    };

    let activeActor: UserResponse = teacherA;

    const serializeGlobal = (sub: (typeof subStore)[number], viewer: UserResponse): GlobalSubmissionItem => {
      const isTeacher = viewer.role === "teacher";
      const isReleased = sub.status === "released";
      const showGrade = isTeacher || isReleased;
      return {
        id: sub.id,
        assignment_id: sub.assignment_id,
        assignment_title: "Compilers Lab 1",
        class_name: "CS-A",
        student_id: sub.student_id,
        student_name: sub.student_name,
        student_email: sub.student_email,
        file_name: sub.file_name,
        file_size: sub.file_size,
        notes: sub.notes,
        submitted_at: sub.submitted_at,
        due_date: "2026-12-20T12:00:00Z",
        is_late: false,
        status: showGrade ? sub.status : "submitted",
        grading_status: isTeacher ? sub.grading_status : isReleased ? "RELEASED" : "UNGRADED",
        grade: showGrade ? sub.grade : null,
        feedback: showGrade ? sub.feedback : null,
        graded_at: showGrade && sub.grade !== null ? "2026-11-16T09:00:00Z" : null,
        released_at: isReleased ? "2026-11-16T10:00:00Z" : null,
        max_marks: 50,
        resubmission_allowed: false,
        resubmission_deadline: null,
        resubmission_note: null,
        attempt_number: sub.attempt_number,
        reevaluation_reason: null,
        reevaluation_id: null,
        download_url: `/api/assignments/201/submissions/${sub.id}/download`,
        preview_url: `/api/assignments/201/submissions/${sub.id}/preview`,
      };
    };

    const serializeDetail = (sub: (typeof subStore)[number], viewer: UserResponse): SubmissionResponse => {
      const isTeacher = viewer.role === "teacher";
      const isReleased = sub.status === "released";
      const showGrade = isTeacher || isReleased;
      return {
        id: sub.id,
        assignment_id: sub.assignment_id,
        student_id: sub.student_id,
        student_name: sub.student_name,
        student_email: sub.student_email,
        file_name: sub.file_name,
        file_size: sub.file_size,
        notes: sub.notes,
        submitted_at: sub.submitted_at,
        is_late: false,
        grade: showGrade ? sub.grade : null,
        feedback: showGrade ? sub.feedback : null,
        status: showGrade ? sub.status : "submitted",
        submission_status: sub.grade !== null ? "GRADED" : "SUBMITTED",
        verification_status: "NOT_REQUIRED",
        grading_status: isTeacher ? sub.grading_status : isReleased ? "RELEASED" : "UNGRADED",
        active_version_id: sub.versions[0]?.id ?? null,
        published_grade_id: isReleased ? 900 + sub.id : null,
        effective_score: showGrade ? sub.grade : null,
        feedback_tags: null,
        graded_at: showGrade && sub.grade !== null ? "2026-11-16T09:00:00Z" : null,
        released_at: isReleased ? "2026-11-16T10:00:00Z" : null,
        max_marks: 50,
        resubmission_allowed: false,
        resubmission_deadline: null,
        resubmission_note: null,
        attempt_number: sub.attempt_number,
        versions: null,
        download_url: `/api/assignments/201/submissions/${sub.id}/download`,
        preview_url: `/api/assignments/201/submissions/${sub.id}/preview`,
      };
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.endsWith("/api/classes")) {
        return jsonResponse(activeActor.id === currentOwnerId ? classes : []);
      }
      if (url.endsWith("/api/assignments")) {
        return jsonResponse(activeActor.id === currentOwnerId ? assignments : []);
      }
      if (url.endsWith("/api/institution/teaching-assignments")) {
        if (activeActor.role === "teacher" && activeActor.id === currentOwnerId) {
          return jsonResponse([
            {
              id: 1,
              class_id: 101,
              class_name: "CS-A",
              subject_id: 501,
              subject_name: "Compilers",
              teacher_id: currentOwnerId,
              teacher_name: activeActor.full_name,
              teacher_email: activeActor.email,
              assigned_by_id: 1,
              created_at: "2026-01-01T00:00:00Z",
              updated_at: "2026-01-01T00:00:00Z",
            },
          ]);
        }
        return jsonResponse([]);
      }
      if (url.endsWith("/api/submissions")) {
        if (activeActor.role === "student") {
          return jsonResponse([serializeGlobal(subStore[21], activeActor)]);
        }
        if (activeActor.id !== currentOwnerId) {
          return jsonResponse([]);
        }
        return jsonResponse(Object.values(subStore).map((s) => serializeGlobal(s, activeActor)));
      }

      const detailMatch = url.match(/\/api\/submissions\/(\d+)$/);
      if (detailMatch && method === "GET") {
        const sid = Number(detailMatch[1]);
        const sub = subStore[sid];
        if (!sub) return jsonResponse({ detail: "Submission not found." }, 404);
        if (activeActor.role === "teacher" && activeActor.id !== currentOwnerId) {
          return jsonResponse({ detail: "Access denied: You do not own this assignment." }, 403);
        }
        if (activeActor.role === "student" && sub.student_id !== activeActor.id) {
          return jsonResponse({ detail: "Access denied." }, 403);
        }
        return jsonResponse(serializeDetail(sub, activeActor));
      }

      const versionsMatch = url.match(/\/api\/submissions\/(\d+)\/versions$/);
      if (versionsMatch && method === "GET") {
        const sid = Number(versionsMatch[1]);
        const sub = subStore[sid];
        if (!sub) return jsonResponse({ detail: "Submission not found." }, 404);
        if (activeActor.role === "teacher" && activeActor.id !== currentOwnerId) {
          return jsonResponse({ detail: "Access denied." }, 403);
        }
        return jsonResponse(sub.versions);
      }

      const gradeMatch = url.match(/\/api\/assignments\/(\d+)\/submissions\/(\d+)\/grade$/);
      if (gradeMatch && method === "PUT") {
        const sid = Number(gradeMatch[2]);
        if (activeActor.id !== currentOwnerId) {
          return jsonResponse({ detail: "Access denied: Assignment reassigned." }, 403);
        }
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          grade: number;
          feedback: string | null;
        };
        if (body.grade > 50 || body.grade < 0) {
          return jsonResponse({ detail: "Grade cannot exceed assignment maximum marks of 50." }, 422);
        }
        const sub = subStore[sid];
        sub.grade = body.grade;
        sub.feedback = body.feedback;
        if (sub.status !== "released") {
          sub.status = "graded";
          sub.grading_status = "DRAFT";
        }
        return jsonResponse(serializeDetail(sub, activeActor));
      }

      const releaseSingleMatch = url.match(/\/api\/assignments\/(\d+)\/submissions\/(\d+)\/release$/);
      if (releaseSingleMatch && method === "POST") {
        const sid = Number(releaseSingleMatch[2]);
        if (activeActor.id !== currentOwnerId) {
          return jsonResponse({ detail: "Access denied: Assignment reassigned." }, 403);
        }
        const sub = subStore[sid];
        sub.status = "released";
        sub.grading_status = "RELEASED";
        return jsonResponse(serializeDetail(sub, activeActor));
      }

      const releaseBulkMatch = url.match(/\/api\/assignments\/(\d+)\/release-grades$/);
      if (releaseBulkMatch && method === "POST") {
        if (activeActor.id !== currentOwnerId) {
          return jsonResponse({ detail: "Access denied: Assignment reassigned." }, 403);
        }
        const body = init?.body ? (JSON.parse(String(init.body)) as { submission_ids?: number[] }) : {};
        let releasedCount = 0;
        for (const sub of Object.values(subStore)) {
          if (
            sub.grade !== null &&
            sub.status !== "released" &&
            (!body.submission_ids || body.submission_ids.includes(sub.id))
          ) {
            sub.status = "released";
            sub.grading_status = "RELEASED";
            releasedCount += 1;
          }
        }
        return jsonResponse({
          released_count: releasedCount,
          message: `Successfully released grades for ${releasedCount} student.`,
        });
      }

      return jsonResponse({ detail: "Not found" }, 404);
    });

    // Step A: Teacher A visits /submissions?class_id=101&assignment_id=201
    const teacherAQueryClient = createTestQueryClient();
    const viewA = render(
      <QueryClientProvider client={teacherAQueryClient}>
        <AuthContext.Provider value={createAuthValue(teacherA)}>
          <MemoryRouter initialEntries={["/submissions?class_id=101&assignment_id=201"]}>
            <SubmissionsPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    expect(await screen.findAllByText("Priya Nair")).not.toHaveLength(0);
    expect(screen.getAllByText("Rohan Das").length).toBeGreaterThanOrEqual(1);

    // Inspect Priya's submission + version history
    const gradeDetailsBtns = screen.getAllByRole("button", { name: /grade \/ details/i });
    await user.click(gradeDetailsBtns[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Submission 1 of 2/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^versions$/i }));
    expect(await within(dialog).findByText(/v2 · lexer_v2\.pdf/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/v1 · lexer_v1\.pdf/i)).toBeInTheDocument();

    // Enforce max-marks validation before API call
    const scoreInput = within(dialog).getByLabelText(/score \(\/50\)/i);
    await user.clear(scoreInput);
    await user.type(scoreInput, "55");
    await user.click(within(dialog).getByRole("button", { name: /save draft grade/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/between 0 and 50/i);

    // Save valid draft grade for Priya (46/50)
    await user.clear(scoreInput);
    await user.type(scoreInput, "46");
    await user.type(within(dialog).getByLabelText(/feedback/i), "Great lexer!");
    await user.click(within(dialog).getByRole("button", { name: /save draft grade/i }));
    expect(await within(dialog).findByText(/saved as draft grade/i)).toBeInTheDocument();
    expect(within(dialog).getByText("DRAFT")).toBeInTheDocument();

    // Check Student view BEFORE release -> draft grade & feedback must stay hidden!
    viewA.unmount();
    activeActor = student;
    const studentQc1 = createTestQueryClient();
    const viewStudentPre = render(
      <QueryClientProvider client={studentQc1}>
        <AuthContext.Provider value={createAuthValue(student)}>
          <MemoryRouter initialEntries={["/submissions"]}>
            <SubmissionsPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    expect(await screen.findByText("Compilers Lab 1")).toBeInTheDocument();
    expect(screen.getByText(/grade and feedback remain hidden until released/i)).toBeInTheDocument();
    expect(screen.queryByText(/46 \/ 50/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Great lexer!/)).not.toBeInTheDocument();
    viewStudentPre.unmount();

    // Switch back to Teacher A: release Priya individually, then draft-grade Rohan and bulk release
    activeActor = teacherA;
    const teacherA2Qc = createTestQueryClient();
    const viewA2 = render(
      <QueryClientProvider client={teacherA2Qc}>
        <AuthContext.Provider value={createAuthValue(teacherA)}>
          <MemoryRouter initialEntries={["/submissions?assignment_id=201"]}>
            <SubmissionsPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    const gradeBtns2 = await screen.findAllByRole("button", { name: /grade \/ details/i });
    await user.click(gradeBtns2[0]);
    const dialog2 = await screen.findByRole("dialog");
    await user.click(within(dialog2).getByRole("button", { name: /release grade/i }));
    expect(await within(dialog2).findByText(/grade released and student notified/i)).toBeInTheDocument();

    // Navigate to Next (Rohan Das) inside dialog preserving filter
    await user.click(within(dialog2).getByRole("button", { name: /next/i }));
    expect(await within(dialog2).findByText(/Submission 2 of 2/i)).toBeInTheDocument();
    const rohanScore = within(dialog2).getByLabelText(/score \(\/50\)/i);
    await user.type(rohanScore, "41");
    await user.click(within(dialog2).getByRole("button", { name: /save draft grade/i }));
    expect(await within(dialog2).findByText(/saved as draft grade/i)).toBeInTheDocument();
    await user.click(within(dialog2).getByRole("button", { name: /close dialog/i }));

    // Bulk release should distinguish 1 draft ready, 1 already released, 0 ungraded
    await waitFor(() => {
      expect(screen.getByText(/1 draft ready/i)).toBeInTheDocument();
      expect(screen.getByText(/1 already released/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /bulk release drafts \(1\)/i }));
    expect(await screen.findByText(/released 1 graded submission/i)).toBeInTheDocument();

    // Reassignment revocation mid-session: Admin reassigns Subject 501 from Teacher A (7) to Teacher B (8)
    currentOwnerId = 8;
    const rohanBtn = screen.getAllByRole("button", { name: /grade \/ details/i })[1];
    await user.click(rohanBtn);
    const revokedDialog = await screen.findByRole("dialog");
    expect(await within(revokedDialog).findByRole("alert")).toHaveTextContent(
      /access denied: you do not own this assignment/i
    );
    viewA2.unmount();

    // Teacher B gains access to Compilers Lab 1 submissions & sees released results
    activeActor = teacherB;
    const teacherBQc = createTestQueryClient();
    const viewB = render(
      <QueryClientProvider client={teacherBQc}>
        <AuthContext.Provider value={createAuthValue(teacherB)}>
          <MemoryRouter initialEntries={["/submissions?class_id=101&assignment_id=201"]}>
            <SubmissionsPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    expect(await screen.findAllByText("Priya Nair")).not.toHaveLength(0);
    expect(screen.getAllByText("46 / 50").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("41 / 50").length).toBeGreaterThanOrEqual(1);
    viewB.unmount();

    // Student still sees released grade & feedback after reassignment
    activeActor = student;
    const studentQc2 = createTestQueryClient();
    render(
      <QueryClientProvider client={studentQc2}>
        <AuthContext.Provider value={createAuthValue(student)}>
          <MemoryRouter initialEntries={["/submissions"]}>
            <SubmissionsPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    expect(await screen.findByText("46 / 50")).toBeInTheDocument();
    expect(screen.getByText("Great lexer!")).toBeInTheDocument();
  });
});
