import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { SettingsPage } from "@/features/settings/pages/SettingsPage";
import { SemestersPage } from "./pages/SemestersPage";
import {
  canTeacherManageSemester,
  isInstitutionalSemester,
  type SemesterDashboardResponse,
  type SemesterResponse,
} from "./types/semester";

function wrapWithProviders(
  ui: React.ReactNode,
  role: "teacher" | "student" = "teacher",
  userId = 1
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue: AuthContextValue = {
    status: "authenticated",
    user: {
      id: userId,
      email: `${role}@edu.test`,
      full_name: "Dr. Foster",
      role,
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    },
    sessionExpired: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(),
  };

  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={authValue}>
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

function makeSemester(overrides: Partial<SemesterResponse> = {}): SemesterResponse {
  return {
    id: 1,
    name: "Fall 2026",
    academic_year: "2026 - 2027",
    start_date: "2026-08-01",
    end_date: "2026-12-20",
    status: "active",
    program: "B.Tech CSE",
    teacher_id: 1,
    teacher_name: "Dr. Foster",
    academic_unit_id: null,
    subject_count: 2,
    student_count: 45,
    assignment_count: 6,
    submission_count: 180,
    completion_rate: 67,
    is_finalized: false,
    finalized_at: null,
    finalized_by_id: null,
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
    ...overrides,
  };
}

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="location-echo">{`${location.pathname}${location.search}`}</div>;
}

describe("Semesters, Notifications & Settings behaviors", () => {
  it("requires confirmation before Archiving or permanently Finalizing a semester", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/semesters")) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              name: "Fall 2026",
              code: "FALL26",
              start_date: "2026-08-01",
              end_date: "2026-12-20",
              status: "active",
              is_current: true,
              teacher_id: 1,
              class_count: 2,
              created_at: "2026-07-01T00:00:00Z",
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/semesters/1/finalize") && init?.method === "POST") {
        return new Response(JSON.stringify({ status: "finalized" }), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    });

    wrapWithProviders(<SemestersPage />, "teacher");
    expect(await screen.findByText("Fall 2026")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /finalize/i }));
    expect(await screen.findByText(/permanent/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /confirm finalize/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/semesters/1/finalize",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("marks notifications read and saves notification preferences in SettingsPage", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/notifications")) {
        return new Response(
          JSON.stringify([
            {
              id: 42,
              title: "New submission",
              message: "Lab 1 uploaded",
              type: "submission_received",
              is_read: false,
              created_at: "2026-11-29T10:00:00Z",
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/notifications/read-all") && init?.method === "PUT") {
        return new Response(JSON.stringify({ message: "Marked read" }), { status: 200 });
      }
      if (url.endsWith("/api/notifications/preferences") && !init?.method) {
        return new Response(
          JSON.stringify({
            in_app_enabled: true,
            email_enabled: false,
            email_on_grade_released: true,
            email_on_deadline: true,
            email_on_reevaluation: false,
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/notifications/preferences") && init?.method === "PUT") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    wrapWithProviders(
      <>
        <NotificationBell />
        <SettingsPage />
      </>,
      "teacher"
    );

    const bellBtn = await screen.findByRole("button", { name: /notifications/i });
    await user.click(bellBtn);
    expect(await screen.findByText("New submission")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /mark all read/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/notifications/read-all",
        expect.objectContaining({ method: "PUT" })
      );
    });

    await user.click(screen.getByRole("button", { name: /save preferences/i }));
    expect(await screen.findByText("Notification preferences saved.")).toBeInTheDocument();
  });

  it("identifies institutional semesters via academic_unit_id and fails closed for unowned semesters", () => {
    expect(isInstitutionalSemester({ academic_unit_id: 4 })).toBe(true);
    expect(isInstitutionalSemester({ academic_unit_id: null })).toBe(false);
    expect(isInstitutionalSemester({ academic_unit_id: undefined })).toBe(false);

    // Must never classify institutional using teacher_id === null alone, while still failing closed for mutations
    const unownedLegacy = makeSemester({ academic_unit_id: null, teacher_id: null });
    expect(isInstitutionalSemester(unownedLegacy)).toBe(false);
    expect(canTeacherManageSemester(unownedLegacy, 1)).toBe(false);

    const institutionalSem = makeSemester({ academic_unit_id: 4, teacher_id: null });
    expect(canTeacherManageSemester(institutionalSem, 1)).toBe(false);

    const otherTeacherSem = makeSemester({ academic_unit_id: null, teacher_id: 99 });
    expect(canTeacherManageSemester(otherTeacherSem, 1)).toBe(false);

    const ownedLegacySem = makeSemester({ academic_unit_id: null, teacher_id: 1 });
    expect(canTeacherManageSemester(ownedLegacySem, 1)).toBe(true);
  });

  it("renders read-only controls, Admin-managed banner, and scoped details for institutional teachers", async () => {
    const user = userEvent.setup();
    const instSem = makeSemester({
      id: 10,
      name: "Spring 2027 (CSE)",
      academic_year: "2026 - 2027",
      program: "B.Tech CSE",
      teacher_id: null,
      teacher_name: null,
      academic_unit_id: 3,
      subject_count: 1,
      student_count: 30,
      assignment_count: 2,
      completion_rate: 80,
    });
    const dashboardPayload: SemesterDashboardResponse = {
      selected_semester: instSem,
      available_semesters: [instSem],
      statistics: {
        subject_count: 1,
        assignment_count: 2,
        submission_count: 48,
        completion_rate: 80,
        completion_rate_label: "80%",
      },
      subjects: [
        {
          id: 501,
          name: "CS-401 Algorithms",
          description: "Assigned CSE section",
          join_code: "HIDDEN",
          assignments_count: 2,
          students_count: 30,
          submission_rate: 80,
          submission_rate_label: "80% submitted",
        },
      ],
      recent_submissions: [
        {
          id: 77,
          student_name: "Alice Student",
          student_email: "alice@edu.test",
          assignment_title: "Graph Lab",
          class_name: "CS-401 Algorithms",
          status: "Submitted",
          relative_time: "2 hours ago",
          is_late: false,
        },
      ],
      upcoming_deadlines: [
        {
          id: 88,
          title: "DP Problem Set",
          class_name: "CS-401 Algorithms",
          due_date: "15 May 2027",
          days_left: 3,
          badge_label: "3 days left",
          badge_urgency: "danger",
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/semesters")) {
        return new Response(JSON.stringify([instSem]), { status: 200 });
      }
      if (url.endsWith("/api/semesters/10/dashboard")) {
        return new Response(JSON.stringify(dashboardPayload), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    });

    wrapWithProviders(<SemestersPage />, "teacher", 1);

    expect(await screen.findByText("Spring 2027 (CSE)")).toBeInTheDocument();
    expect(screen.getByText(/institutional semesters are managed by admin/i)).toBeInTheDocument();
    expect(screen.getByText("Institution Managed")).toBeInTheDocument();
    expect(screen.getByText("1 assigned classes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /report/i })).toHaveAttribute("href", "/reports");

    // All semester mutation controls must be hidden
    expect(screen.queryByRole("button", { name: /create semester/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^finalize$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^archive$/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /delete spring 2027/i })
    ).not.toBeInTheDocument();

    // Permitted navigation & scoped academic details dialog
    await user.click(screen.getByRole("button", { name: /view details/i }));
    expect(await screen.findByText("CS-401 Algorithms")).toBeInTheDocument();
    expect(screen.getByText("DP Problem Set")).toBeInTheDocument();
    expect(screen.getByText("Alice Student")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /assignments/i })).toHaveAttribute(
      "href",
      "/assignments?class_id=501"
    );
  });

  it("handles 403 and 404 error states on semester list and semester details dialog", async () => {
    const user = userEvent.setup();
    const sem = makeSemester({
      id: 12,
      name: "Reassigned Term",
      academic_unit_id: 5,
      teacher_id: null,
    });
    let listShouldFail = true;

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/semesters")) {
        if (listShouldFail) {
          return new Response(JSON.stringify({ detail: "Access denied" }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify([sem]), { status: 200 });
      }
      if (url.endsWith("/api/semesters/12/dashboard")) {
        return new Response(JSON.stringify({ detail: "Not assigned" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("[]", { status: 200 });
    });

    wrapWithProviders(<SemestersPage />, "teacher", 1);

    expect(
      await screen.findByText(/access restricted: you do not have permission to view these semesters/i)
    ).toBeInTheDocument();

    listShouldFail = false;
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Reassigned Term")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /view details/i }));
    expect(
      await screen.findByText(
        /access restricted: you are not assigned to any subject in this semester/i
      )
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith("/api/semesters/12/dashboard", expect.anything());
  });

  it("hides Create Semester on empty state for institutional teachers and preserves it for legacy teachers", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/semesters")) {
        return new Response("[]", { status: 200 });
      }
      if (url.endsWith("/api/institution")) {
        return new Response(
          JSON.stringify({
            institution: { id: 1, name: "State Univ", code: "SU", is_singleton: true },
            academic_units: [{ id: 2, name: "CSE", unit_type: "department" }],
          }),
          { status: 200 }
        );
      }
      return new Response("[]", { status: 200 });
    });

    const instView = wrapWithProviders(<SemestersPage />, "teacher", 1);
    expect(await screen.findByText("No assigned semesters yet")).toBeInTheDocument();
    expect(screen.getByText(/institutional semesters are managed by admin/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create semester/i })).not.toBeInTheDocument();
    instView.unmount();

    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/semesters")) {
        return new Response("[]", { status: 200 });
      }
      if (url.endsWith("/api/institution")) {
        return new Response(JSON.stringify({ institution: null, academic_units: [] }), {
          status: 200,
        });
      }
      return new Response("[]", { status: 200 });
    });

    wrapWithProviders(<SemestersPage />, "teacher", 1);
    expect(await screen.findByText("No semesters found")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /create semester/i }).length).toBeGreaterThan(0);
  });

  it("preserves legacy Edit, Archive, Delete, and Create workflows while scoping out institutional cards in hybrid view", async () => {
    const user = userEvent.setup();
    const legacySem = makeSemester({
      id: 21,
      name: "Legacy Term 2025",
      academic_unit_id: null,
      teacher_id: 1,
      status: "active",
      is_finalized: false,
    });
    const instSem = makeSemester({
      id: 22,
      name: "Institutional Term 2026",
      academic_unit_id: 9,
      teacher_id: null,
      status: "active",
      is_finalized: false,
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/semesters") && !init?.method) {
        return new Response(JSON.stringify([legacySem, instSem]), { status: 200 });
      }
      if (url.endsWith("/api/semesters/21/archive") && init?.method === "POST") {
        return new Response(JSON.stringify({ ...legacySem, status: "archived" }), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    });

    wrapWithProviders(<SemestersPage />, "teacher", 1);

    const legacyHeading = await screen.findByText("Legacy Term 2025");
    const legacyCard = legacyHeading.closest(".af-glass-card") as HTMLElement;
    const instHeading = screen.getByText("Institutional Term 2026");
    const instCard = instHeading.closest(".af-glass-card") as HTMLElement;

    expect(within(instCard).getByText("Institution Managed")).toBeInTheDocument();
    expect(within(instCard).queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
    expect(within(instCard).queryByRole("button", { name: /^archive$/i })).not.toBeInTheDocument();
    expect(within(instCard).queryByRole("button", { name: /^finalize$/i })).not.toBeInTheDocument();
    expect(
      within(instCard).queryByRole("button", { name: /delete institutional term 2026/i })
    ).not.toBeInTheDocument();

    expect(within(legacyCard).getByRole("button", { name: /^edit$/i })).toBeInTheDocument();
    expect(within(legacyCard).getByRole("button", { name: /^finalize$/i })).toBeInTheDocument();
    expect(
      within(legacyCard).getByRole("button", { name: /delete legacy term 2025/i })
    ).toBeInTheDocument();
    await user.click(within(legacyCard).getByRole("button", { name: /^archive$/i }));
    await user.click(screen.getByRole("button", { name: /archive semester/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/semesters/21/archive",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("renders loading and 404 error states and preserves legacy Create/Edit/Delete workflows", async () => {
    const user = userEvent.setup();
    let mode: "pending" | "not_found" | "ready" = "pending";
    const legacySem = makeSemester({
      id: 31,
      name: "Winter 2026",
      academic_unit_id: null,
      teacher_id: 1,
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/semesters") && !init?.method) {
        if (mode === "pending") {
          return new Promise<Response>(() => {});
        }
        if (mode === "not_found") {
          return new Response(JSON.stringify({ detail: "Semesters not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify([legacySem]), { status: 200 });
      }
      if (url.endsWith("/api/semesters/31") && init?.method === "PUT") {
        return new Response(
          JSON.stringify({ ...legacySem, name: "Winter 2026 Updated" }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/semesters/31") && init?.method === "DELETE") {
        return new Response(JSON.stringify({ message: "Deleted Winter 2026", id: 31 }), {
          status: 200,
        });
      }
      return new Response("[]", { status: 200 });
    });

    const view1 = wrapWithProviders(<SemestersPage />, "teacher", 1);
    expect(screen.getByText(/loading semesters/i)).toBeInTheDocument();
    view1.unmount();

    mode = "not_found";
    const view2 = wrapWithProviders(<SemestersPage />, "teacher", 1);
    expect(
      await screen.findByText(/semesters could not be found or are no longer available/i)
    ).toBeInTheDocument();

    mode = "ready";
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Winter 2026")).toBeInTheDocument();

    // Edit workflow
    await user.click(screen.getByRole("button", { name: /^edit$/i }));
    const nameInput = screen.getByLabelText(/semester name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Winter 2026 Updated");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/semesters/31",
        expect.objectContaining({ method: "PUT" })
      );
    });

    // Delete workflow
    await user.click(screen.getByRole("button", { name: /delete winter 2026/i }));
    await user.click(screen.getByRole("button", { name: /delete semester/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/semesters/31",
        expect.objectContaining({ method: "DELETE" })
      );
    });
    view2.unmount();
  });

  it("navigates from NotificationBell with preserved query params for /#assignments?resubmit=42", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/notifications")) {
        return new Response(
          JSON.stringify([
            {
              id: 55,
              user_id: 1,
              title: "Resubmission Authorized",
              message: "Please resubmit Lab 2",
              type: "resubmission_authorized",
              link_url: "/#assignments?resubmit=42",
              is_read: false,
              created_at: "2026-12-01T10:00:00Z",
            },
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/notifications/55/read") && init?.method === "PUT") {
        return new Response(JSON.stringify({ id: 55, is_read: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const authValue: AuthContextValue = {
      status: "authenticated",
      user: {
        id: 1,
        email: "student@edu.test",
        full_name: "Student One",
        role: "student",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      sessionExpired: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
    };

    render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={authValue}>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <NotificationBell />
            <Routes>
              <Route path="/dashboard" element={<div>Dashboard View</div>} />
              <Route path="/assignments" element={<LocationEcho />} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    const bellBtn = await screen.findByRole("button", { name: /notifications/i });
    await user.click(bellBtn);
    await user.click(await screen.findByText("Resubmission Authorized"));

    expect(await screen.findByTestId("location-echo")).toHaveTextContent(
      "/assignments?resubmit=42"
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/notifications/55/read",
      expect.objectContaining({ method: "PUT" })
    );
  });
});

