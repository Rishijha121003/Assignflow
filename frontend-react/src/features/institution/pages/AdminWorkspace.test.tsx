import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "@/components/ui/Dialog";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import type { UserRole } from "@/types/auth";
import type {
  AcademicUnitResponse,
  InstitutionalSemesterResponse,
} from "../types/institution";
import { AdminClassesPage } from "./AdminClassesPage";
import { AdminOverviewPage } from "./AdminOverviewPage";
import { AdminSemestersPage } from "./AdminSemestersPage";
import { AdminTeachersPage } from "./AdminTeachersPage";
import { AdminUnitsPage } from "./AdminUnitsPage";

function renderAdminView(ui: ReactNode, role: UserRole = "admin") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue: AuthContextValue = {
    status: "authenticated",
    user: {
      id: 1,
      email: `${role}@college.edu`,
      full_name: role === "admin" ? "Dean Admin" : "Student User",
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
        <MemoryRouter initialEntries={["/admin"]}>{ui}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

function jsonResp(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status });
}

const sampleInstitution = {
  id: 1,
  name: "Apex Institute of Technology",
  code: "APEX",
  is_singleton: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const schoolUnit: AcademicUnitResponse = {
  id: 10,
  institution_id: 1,
  parent_unit_id: null,
  name: "School of Engineering",
  code: "SOE",
  unit_type: "school",
  created_at: "2026-01-02T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

const deptUnit: AcademicUnitResponse = {
  id: 11,
  institution_id: 1,
  parent_unit_id: 10,
  name: "Computer Science",
  code: "CSE",
  unit_type: "department",
  created_at: "2026-01-03T00:00:00Z",
  updated_at: "2026-01-03T00:00:00Z",
};

describe("Admin Workspace Pages", () => {
  it("renders loading, error/retry, and empty states on AdminOverviewPage", async () => {
    const user = userEvent.setup();
    let resolveFirst!: (r: Response) => void;
    let callCount = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/institution") {
        callCount += 1;
        if (callCount === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          });
        }
        if (callCount === 2) {
          return jsonResp({ detail: "Database unavailable" }, 503);
        }
        return jsonResp({ institution: sampleInstitution, academic_units: [] }, 200);
      }
      return jsonResp([], 200);
    });

    renderAdminView(<AdminOverviewPage />);
    expect(screen.getByText(/loading institutional overview/i)).toBeInTheDocument();

    resolveFirst(jsonResp({ detail: "Failed first" }, 500));
    expect(await screen.findByText(/failed first/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText(/database unavailable/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Apex Institute of Technology")).toBeInTheDocument();
    expect(screen.getByText(/no academic units assigned/i)).toBeInTheDocument();
  });

  it("enforces School Admin vs Department Admin unit creation rules on AdminUnitsPage", async () => {
    const user = userEvent.setup();
    const unitsState = [schoolUnit, deptUnit];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/institution") {
        return jsonResp({ institution: sampleInstitution, academic_units: unitsState }, 200);
      }
      if (url === "/api/institution/units" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          name: string;
          code: string | null;
          parent_unit_id: number;
          unit_type: string;
        };
        const created = {
          id: 12,
          institution_id: 1,
          parent_unit_id: body.parent_unit_id,
          name: body.name,
          code: body.code,
          unit_type: body.unit_type,
          created_at: "2026-01-04T00:00:00Z",
          updated_at: "2026-01-04T00:00:00Z",
        };
        unitsState.push(created);
        return jsonResp(created, 201);
      }
      if (url === "/api/institution/units") {
        return jsonResp(unitsState, 200);
      }
      return jsonResp({}, 200);
    });

    const schoolRender = renderAdminView(<AdminUnitsPage />);
    expect(await screen.findByText("School of Engineering")).toBeInTheDocument();
    expect(screen.getByText("Computer Science")).toBeInTheDocument();

    // School Admin can open Create Department
    await user.click(screen.getByRole("button", { name: /create department/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/department name/i), "Mechanical Engineering");
    await user.type(within(dialog).getByLabelText(/department code/i), "ME");
    await user.click(within(dialog).getByRole("button", { name: /create department/i }));

    expect(await screen.findByText("Mechanical Engineering")).toBeInTheDocument();
    schoolRender.unmount();

    // Department Admin (no school units in scope) cannot create departments
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/institution") {
        return jsonResp({ institution: sampleInstitution, academic_units: [deptUnit] }, 200);
      }
      if (url === "/api/institution/units") {
        return jsonResp([deptUnit], 200);
      }
      return jsonResp({}, 200);
    });

    renderAdminView(<AdminUnitsPage />);
    expect(await screen.findByText("Computer Science")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create department/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/creating child departments requires school admin scope/i)
    ).toBeInTheDocument();
  });

  it("invites teachers with a one-time link and surfaces suspension conflict errors on AdminTeachersPage", async () => {
    const user = userEvent.setup();
    const teachers = [
      {
        id: 5,
        email: "jane@college.edu",
        full_name: "Dr. Jane Foster",
        role: "teacher",
        is_active: true,
        account_status: "active",
        assigned_subject_count: 2,
        created_at: "2026-01-05T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/institution/units") return jsonResp([deptUnit], 200);
      if (url === "/api/institution/units/11/teachers/invite" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { email: string; full_name: string };
        const created = {
          id: 6,
          email: body.email,
          full_name: body.full_name,
          role: "teacher",
          is_active: false,
          account_status: "invited",
          assigned_subject_count: 0,
          created_at: "2026-02-01T00:00:00Z",
          invitation_url: "http://localhost:5173/activate?token=one_time_tok_123456",
          invitation_email_sent: false,
        };
        teachers.push(created);
        return jsonResp(created, 201);
      }
      if (url.endsWith("/status") && init?.method === "PATCH") {
        return jsonResp(
          {
            detail:
              "Cannot deactivate teacher while they have active teaching assignments in academic units outside your authorized scope.",
          },
          409
        );
      }
      if (url.startsWith("/api/institution/units/11/teachers")) {
        return jsonResp(teachers, 200);
      }
      return jsonResp({}, 200);
    });

    renderAdminView(<AdminTeachersPage />);
    expect(await screen.findAllByText("Dr. Jane Foster")).not.toHaveLength(0);

    await user.click(screen.getByRole("button", { name: /invite teacher/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Full Name"), "Prof. Vikram Rao");
    await user.type(within(dialog).getByLabelText("Email Address"), "vikram@college.edu");
    await user.click(within(dialog).getByRole("button", { name: /create invitation/i }));

    // One-time activation URL dialog shown cleanly with honest SMTP notice
    const inviteLinkDialog = await screen.findByRole("dialog");
    expect(within(inviteLinkDialog).getByText(/one_time_tok_123456/)).toBeInTheDocument();
    expect(within(inviteLinkDialog).getByText(/smtp.*not configured/i)).toBeInTheDocument();
    await user.click(within(inviteLinkDialog).getByRole("button", { name: "Done" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect((await screen.findAllByText("Prof. Vikram Rao")).length).toBeGreaterThanOrEqual(1);

    // Test 409 error surfacing on suspension
    const suspendButtons = screen.getAllByRole("button", { name: /suspend/i });
    await user.click(suspendButtons[0]);
    const confirmDialog = await screen.findByRole("dialog");
    await user.click(within(confirmDialog).getByRole("button", { name: /confirm suspend/i }));

    expect(
      await within(confirmDialog).findByText(/academic units outside your authorized scope/i)
    ).toBeInTheDocument();
  });

  it("validates semester dates and creates institutional semesters on AdminSemestersPage", async () => {
    const user = userEvent.setup();
    const semesters: InstitutionalSemesterResponse[] = [
      {
        id: 21,
        name: "Spring 2026",
        academic_year: "2025 - 2026",
        start_date: "2026-01-10",
        end_date: "2026-05-20",
        status: "active",
        program: "B.Tech CSE",
        teacher_id: null,
        teacher_name: null,
        academic_unit_id: 11,
        subject_count: 0,
        student_count: 0,
        assignment_count: 0,
        submission_count: 0,
        completion_rate: 0,
        is_finalized: false,
        finalized_at: null,
        finalized_by_id: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === "/api/institution/units") return jsonResp([deptUnit], 200);
      if (url === "/api/institution/units/11/semesters" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as {
          name: string;
          academic_year: string;
          start_date: string;
          end_date: string;
          status: string;
          program: string | null;
        };
        const created = { ...semesters[0], id: 22, ...body };
        semesters.push(created);
        return jsonResp(created, 201);
      }
      if (url === "/api/institution/units/11/semesters") return jsonResp(semesters, 200);
      return jsonResp({}, 200);
    });

    renderAdminView(<AdminSemestersPage />);
    expect((await screen.findAllByText("Spring 2026")).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /create semester/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Semester Name"), "Fall 2026");
    const startInput = within(dialog).getByLabelText("Start Date");
    const endInput = within(dialog).getByLabelText("End Date");
    await user.clear(startInput);
    await user.type(startInput, "2026-12-20");
    await user.clear(endInput);
    await user.type(endInput, "2026-08-01");
    await user.click(within(dialog).getByRole("button", { name: /create semester/i }));

    expect(
      await within(dialog).findByText("End date must be on or after start date.")
    ).toBeInTheDocument();

    await user.clear(endInput);
    await user.type(endInput, "2026-12-25");
    await user.click(within(dialog).getByRole("button", { name: /create semester/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect((await screen.findAllByText("Fall 2026")).length).toBeGreaterThanOrEqual(1);
  });

  it("handles class creation, sole Class-Subject-Teacher assign/reassign/unassign, and student enrollment/removal", async () => {
    const user = userEvent.setup();
    const teachers = [
      {
        id: 5,
        email: "jane@college.edu",
        full_name: "Dr. Jane Foster",
        role: "teacher",
        is_active: true,
        assigned_subject_count: 0,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: 6,
        email: "rao@college.edu",
        full_name: "Prof. Rao",
        role: "teacher",
        is_active: true,
        assigned_subject_count: 0,
        created_at: "2026-01-01T00:00:00Z",
      },
    ];
    const classes = [
      {
        id: 30,
        name: "CSE 3A",
        description: "Core Section",
        join_code: "CSE3A1",
        teacher_id: null,
        teacher_name: null,
        semester_id: 21,
        semester_name: "Spring 2026",
        academic_unit_id: 11,
        student_count: 0,
        assignment_count: 0,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];
    let subjects = [
      {
        id: 40,
        name: "Compilers",
        class_id: 30,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];
    let cstRows: Array<{
      id: number;
      class_id: number;
      class_name: string;
      subject_id: number;
      subject_name: string;
      teacher_id: number;
      teacher_name: string;
      teacher_email: string;
      assigned_by_id: number;
      created_at: string;
      updated_at: string;
    }> = [];
    let students: Array<{
      id: number;
      full_name: string;
      email: string;
      enrolled_at: string;
    }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/institution/units") return jsonResp([deptUnit], 200);
      if (url === "/api/institution/units/11/semesters") {
        return jsonResp([{ id: 21, name: "Spring 2026", academic_year: "2025 - 2026" }], 200);
      }
      if (url === "/api/institution/units/11/classes" && method === "GET") {
        return jsonResp(classes, 200);
      }
      if (url.startsWith("/api/institution/units/11/teachers")) {
        return jsonResp(teachers, 200);
      }
      if (url === "/api/institution/classes/30/subjects" && method === "GET") {
        return jsonResp(subjects, 200);
      }
      if (url === "/api/institution/classes/30/subjects" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { name: string };
        const sub = {
          id: 41,
          name: body.name,
          class_id: 30,
          created_at: "2026-01-02T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        };
        subjects = [...subjects, sub];
        return jsonResp(sub, 201);
      }
      if (url === "/api/institution/classes/30/teacher-assignments" && method === "GET") {
        return jsonResp(cstRows, 200);
      }
      if (url === "/api/institution/classes/30/subjects/40/teacher" && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as { teacher_id: number };
        const teacher = teachers.find((t) => t.id === body.teacher_id)!;
        cstRows = [
          {
            id: 50,
            class_id: 30,
            class_name: "CSE 3A",
            subject_id: 40,
            subject_name: "Compilers",
            teacher_id: teacher.id,
            teacher_name: teacher.full_name,
            teacher_email: teacher.email,
            assigned_by_id: 1,
            created_at: "2026-01-02T00:00:00Z",
            updated_at: "2026-01-02T00:00:00Z",
          },
        ];
        return jsonResp(cstRows[0], 200);
      }
      if (url === "/api/institution/classes/30/subjects/40/teacher" && method === "DELETE") {
        cstRows = [];
        return jsonResp(null, 204);
      }
      if (url === "/api/institution/classes/30/students" && method === "GET") {
        return jsonResp(students, 200);
      }
      if (url === "/api/institution/classes/30/students" && method === "POST") {
        const created = {
          id: 88,
          full_name: "Aarav Patel",
          email: "aarav@college.edu",
          enrolled_at: "2026-02-01T00:00:00Z",
        };
        students = [created];
        return jsonResp(created, 201);
      }
      if (url === "/api/institution/classes/30/students/88" && method === "DELETE") {
        students = [];
        return jsonResp(null, 204);
      }
      return jsonResp({}, 200);
    });

    renderAdminView(<AdminClassesPage />);
    expect(await screen.findByText("CSE 3A")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /subjects, teachers & students/i }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Compilers")).toBeInTheDocument();

    // Assign Teacher A to Compilers
    const teacherSelect = within(dialog).getByLabelText("Responsible teacher for Compilers");
    await user.selectOptions(teacherSelect, "5");
    await user.click(within(dialog).getByRole("button", { name: /^assign$/i }));
    expect(await within(dialog).findByText("Teacher: Dr. Jane Foster")).toBeInTheDocument();

    // Reassign button is disabled while same teacher is selected
    const reassignBtn = within(dialog).getByRole("button", { name: /^reassign$/i });
    expect(reassignBtn).toBeDisabled();

    // Reassign to Teacher B
    await user.selectOptions(teacherSelect, "6");
    expect(reassignBtn).toBeEnabled();
    await user.click(reassignBtn);
    expect(await within(dialog).findByText("Teacher: Prof. Rao")).toBeInTheDocument();

    // Unassign Teacher B via confirmation dialog
    await user.click(within(dialog).getByRole("button", { name: /^unassign$/i }));
    const confirmUnassignDialog = screen
      .getAllByRole("dialog")
      .find((el) => within(el).queryByText("Unassign Responsible Teacher"));
    expect(confirmUnassignDialog).toBeDefined();
    await user.click(
      within(confirmUnassignDialog!).getByRole("button", { name: /confirm unassign/i })
    );
    expect(await within(dialog).findByText("Unassigned")).toBeInTheDocument();

    // Switch to Enrolled Students tab
    await user.click(within(dialog).getByRole("tab", { name: /enrolled students/i }));
    await user.type(within(dialog).getByLabelText("Student Email"), "not-an-email");
    await user.click(within(dialog).getByRole("button", { name: /enroll student/i }));
    expect(
      await within(dialog).findByText("Enter a valid student email address.")
    ).toBeInTheDocument();

    const emailInput = within(dialog).getByLabelText("Student Email");
    await user.clear(emailInput);
    await user.type(emailInput, "aarav@college.edu");
    await user.click(within(dialog).getByRole("button", { name: /enroll student/i }));
    expect(await within(dialog).findByText("Aarav Patel")).toBeInTheDocument();

    // Remove enrolled student via confirmation dialog
    await user.click(within(dialog).getByRole("button", { name: "Remove Aarav Patel" }));
    const confirmRemoveDialog = screen
      .getAllByRole("dialog")
      .find((el) => within(el).queryByText("Remove Student Enrollment"));
    expect(confirmRemoveDialog).toBeDefined();
    await user.click(
      within(confirmRemoveDialog!).getByRole("button", { name: /confirm remove/i })
    );
    expect(await within(dialog).findByText(/no students enrolled yet/i)).toBeInTheDocument();
  });

  it("blocks non-admin users from /admin/classes via ProtectedRoute", async () => {
    const authValue: AuthContextValue = {
      status: "authenticated",
      user: {
        id: 2,
        email: "teacher@college.edu",
        full_name: "Teacher User",
        role: "teacher",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      sessionExpired: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
    };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={authValue}>
          <MemoryRouter initialEntries={["/admin/classes"]}>
            <Routes>
              <Route
                path="/admin/classes"
                element={
                  <ProtectedRoute allowedRoles={["admin"]}>
                    <AdminClassesPage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    expect(await screen.findByText("Access Restricted")).toBeInTheDocument();
  });

  it("enforces semester unlink guard and preserves unsaved class edits on join-code rotation and semester refetch", async () => {
    const user = userEvent.setup();
    let semestersFetchCount = 0;
    const patchCalls: Array<Record<string, unknown>> = [];
    const classesState = [
      {
        id: 30,
        name: "CSE 3A",
        description: "Original description",
        join_code: "OLDCODE1",
        teacher_id: null,
        teacher_name: null,
        semester_id: 21,
        semester_name: "Spring 2026",
        academic_unit_id: 11,
        student_count: 0,
        assignment_count: 0,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/institution/units") return jsonResp([deptUnit], 200);
      if (url === "/api/institution/units/11/semesters") {
        semestersFetchCount += 1;
        return jsonResp(
          [
            { id: 21, name: "Spring 2026", academic_year: "2025 - 2026" },
            ...(semestersFetchCount > 1
              ? [{ id: 22, name: "Fall 2026", academic_year: "2026 - 2027" }]
              : []),
          ],
          200
        );
      }
      if (url === "/api/institution/units/11/classes" && method === "GET") {
        return jsonResp(classesState, 200);
      }
      if (url === "/api/institution/classes/30" && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        patchCalls.push(body);
        if (body.regenerate_join_code) {
          classesState[0] = { ...classesState[0], join_code: "NEWCODE9" };
        } else {
          classesState[0] = {
            ...classesState[0],
            name: String(body.name ?? classesState[0].name),
            description: String(body.description ?? classesState[0].description),
          };
        }
        return jsonResp(classesState[0], 200);
      }
      return jsonResp({}, 200);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const authValue: AuthContextValue = {
      status: "authenticated",
      user: {
        id: 1,
        email: "admin@college.edu",
        full_name: "Dean Admin",
        role: "admin",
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
          <MemoryRouter initialEntries={["/admin/classes"]}>
            <AdminClassesPage />
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    expect(await screen.findByText("CSE 3A")).toBeInTheDocument();

    // Open Create Class first to verify Create still allows "No semester linked"
    await user.click(screen.getByRole("button", { name: /create class/i }));
    const createDialog = await screen.findByRole("dialog");
    expect(
      within(createDialog).getByRole("option", { name: "No semester linked" })
    ).toBeInTheDocument();
    await user.click(within(createDialog).getByRole("button", { name: "Cancel" }));

    // Open Edit Class for linked class 30
    await user.click(screen.getByRole("button", { name: "Edit CSE 3A" }));
    const editDialog = await screen.findByRole("dialog");
    expect(
      within(editDialog).queryByRole("option", { name: "No semester linked" })
    ).not.toBeInTheDocument();
    expect(
      within(editDialog).getByText(/unlinking is not supported/i)
    ).toBeInTheDocument();

    // Type unsaved edits
    const nameInput = within(editDialog).getByLabelText("Class Name");
    await user.clear(nameInput);
    await user.type(nameInput, "CSE 3A Honors");

    // Rotate join code while unsaved edits are in the form
    await user.click(within(editDialog).getByRole("button", { name: /rotate join code/i }));
    expect(await within(editDialog).findByText("NEWCODE9")).toBeInTheDocument();
    expect(within(editDialog).getByLabelText("Class Name")).toHaveValue("CSE 3A Honors");

    // Trigger background semesters refetch while form stays open
    await qc.refetchQueries({ queryKey: ["institution", "semesters", 11] });
    expect(await within(editDialog).findByRole("option", { name: /Fall 2026/i })).toBeInTheDocument();
    expect(within(editDialog).getByLabelText("Class Name")).toHaveValue("CSE 3A Honors");

    // Save changes and confirm semester_id is preserved (not null)
    await user.click(within(editDialog).getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(patchCalls[patchCalls.length - 1]).toEqual({
      name: "CSE 3A Honors",
      description: "Original description",
      semester_id: 21,
    });
  });

  it("displays inactive assigned teacher, preserves unrelated teacher drafts, validates subject rename, and handles nested dialog Escape", async () => {
    const user = userEvent.setup();
    const putBodies: Array<{ subjectId: number; body: unknown }> = [];
    const enrollBodies: Array<Record<string, unknown>> = [];

    const activeTeachers = [
      {
        id: 5,
        email: "jane@college.edu",
        full_name: "Dr. Jane Foster",
        role: "teacher",
        is_active: true,
        assigned_subject_count: 1,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: 6,
        email: "rao@college.edu",
        full_name: "Prof. Rao",
        role: "teacher",
        is_active: true,
        assigned_subject_count: 0,
        created_at: "2026-01-01T00:00:00Z",
      },
    ];
    let subjects = [
      {
        id: 40,
        name: "Compilers",
        class_id: 30,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      {
        id: 41,
        name: "Operating Systems",
        class_id: 30,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];
    const cstRows = [
      {
        id: 50,
        class_id: 30,
        class_name: "CSE 3A",
        subject_id: 40,
        subject_name: "Compilers",
        teacher_id: 5,
        teacher_name: "Dr. Jane Foster",
        teacher_email: "jane@college.edu",
        assigned_by_id: 1,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      {
        // Inactive teacher (not returned in active_only=true list)
        id: 51,
        class_id: 30,
        class_name: "CSE 3A",
        subject_id: 41,
        subject_name: "Operating Systems",
        teacher_id: 99,
        teacher_name: "Retired Prof. Sen",
        teacher_email: "sen@college.edu",
        assigned_by_id: 1,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/institution/units") return jsonResp([deptUnit], 200);
      if (url === "/api/institution/units/11/semesters") return jsonResp([], 200);
      if (url === "/api/institution/units/11/classes") {
        return jsonResp(
          [
            {
              id: 30,
              name: "CSE 3A",
              description: null,
              join_code: "CSE3A1",
              teacher_id: null,
              teacher_name: null,
              semester_id: null,
              semester_name: null,
              academic_unit_id: 11,
              student_count: 0,
              assignment_count: 0,
              created_at: "2026-01-01T00:00:00Z",
              updated_at: "2026-01-01T00:00:00Z",
            },
          ],
          200
        );
      }
      if (url.startsWith("/api/institution/units/11/teachers")) {
        return jsonResp(activeTeachers, 200);
      }
      if (url === "/api/institution/classes/30/subjects" && method === "GET") {
        return jsonResp(subjects, 200);
      }
      if (url === "/api/institution/classes/30/subjects" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { name: string };
        const created = {
          id: 42,
          name: body.name,
          class_id: 30,
          created_at: "2026-01-02T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        };
        subjects = [...subjects, created];
        return jsonResp(created, 201);
      }
      if (url === "/api/institution/classes/30/subjects/41" && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as { name: string };
        subjects = subjects.map((s) => (s.id === 41 ? { ...s, name: body.name } : s));
        return jsonResp(subjects.find((s) => s.id === 41), 200);
      }
      if (url === "/api/institution/classes/30/teacher-assignments") {
        return jsonResp(cstRows, 200);
      }
      if (url.match(/\/subjects\/\d+\/teacher$/) && method === "PUT") {
        const subjectId = Number(url.split("/").slice(-2)[0]);
        putBodies.push({ subjectId, body: JSON.parse(String(init?.body)) });
        return jsonResp(cstRows[0], 200);
      }
      if (url === "/api/institution/classes/30/students" && method === "GET") {
        return jsonResp([], 200);
      }
      if (url === "/api/institution/classes/30/students" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        enrollBodies.push(body);
        return jsonResp(
          {
            id: 42,
            full_name: "Meera Nair",
            email: "meera@college.edu",
            enrolled_at: "2026-02-01T00:00:00Z",
          },
          201
        );
      }
      return jsonResp({}, 200);
    });

    renderAdminView(<AdminClassesPage />);
    expect(await screen.findByText("CSE 3A")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /subjects, teachers & students/i }));

    const manageDialog = await screen.findByRole("dialog");
    expect(await within(manageDialog).findByText("Teacher: Retired Prof. Sen (Inactive)")).toBeInTheDocument();

    const osSelect = within(manageDialog).getByLabelText("Responsible teacher for Operating Systems");
    expect(osSelect).toHaveValue("99");
    expect(
      within(osSelect).getByRole("option", { name: /Retired Prof\. Sen.*Inactive/i })
    ).toBeDisabled();

    // Change Compilers teacher draft WITHOUT saving
    const compilersSelect = within(manageDialog).getByLabelText("Responsible teacher for Compilers");
    await user.selectOptions(compilersSelect, "6");
    expect(compilersSelect).toHaveValue("6");

    // Add a new unrelated subject (triggers subjects query refetch/update)
    await user.type(within(manageDialog).getByLabelText("New Subject"), "Computer Networks");
    await user.click(within(manageDialog).getByRole("button", { name: /add subject/i }));
    expect(await within(manageDialog).findByText("Computer Networks")).toBeInTheDocument();

    // Subject A (Compilers) draft selection MUST be preserved!
    expect(within(manageDialog).getByLabelText("Responsible teacher for Compilers")).toHaveValue("6");

    // Subject Rename duplicate & length validation
    await user.click(within(manageDialog).getByRole("button", { name: "Rename Operating Systems" }));
    const renameInput = within(manageDialog).getByLabelText("Rename subject");
    expect(renameInput).toHaveAttribute("maxlength", "100");
    await user.clear(renameInput);
    await user.type(renameInput, "Compilers");
    await user.click(within(manageDialog).getByRole("button", { name: /^save$/i }));
    expect(
      await within(manageDialog).findByText(/Subject "Compilers" already exists in this class/i)
    ).toBeInTheDocument();

    // Save valid rename
    await user.clear(renameInput);
    await user.type(renameInput, "Distributed Systems");
    await user.click(within(manageDialog).getByRole("button", { name: /^save$/i }));
    expect(await within(manageDialog).findByText("Distributed Systems")).toBeInTheDocument();

    // Reassign subject previously held by inactive teacher to an active teacher
    const dsSelect = within(manageDialog).getByLabelText("Responsible teacher for Distributed Systems");
    await user.selectOptions(dsSelect, "6");
    const reassignButtons = within(manageDialog).getAllByRole("button", { name: /^reassign$/i });
    await user.click(reassignButtons[1]);
    await waitFor(() =>
      expect(putBodies).toEqual([{ subjectId: 41, body: { teacher_id: 6 } }])
    );

    // Nested dialog Escape should close ONLY the topmost confirmation dialog
    await user.click(within(manageDialog).getByRole("button", { name: "Delete Computer Networks" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByText(/Manage Class — CSE 3A/)).toBeInTheDocument();

    // Enroll student By Student ID and verify mutually exclusive payload
    await user.click(within(manageDialog).getByRole("tab", { name: /enrolled students/i }));
    await user.click(within(manageDialog).getByRole("button", { name: "By Student ID" }));
    await user.type(within(manageDialog).getByLabelText("Student User ID"), "42");
    await user.click(within(manageDialog).getByRole("button", { name: /enroll student/i }));
    await waitFor(() => expect(enrollBodies).toEqual([{ student_id: 42 }]));
  });

  it("resets teacher invite email on Cancel and surfaces KPI/overview query errors", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/institution/units") return jsonResp([deptUnit], 200);
      if (url.startsWith("/api/institution/units/11/teachers")) return jsonResp([], 200);
      return jsonResp({}, 200);
    });

    const teachersView = renderAdminView(<AdminTeachersPage />);
    await user.click(await screen.findByRole("button", { name: /invite teacher/i }));
    const dialog1 = await screen.findByRole("dialog");
    await user.type(within(dialog1).getByLabelText("Email Address"), "draft@college.edu");
    await user.click(within(dialog1).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /invite teacher/i }));
    const dialog2 = await screen.findByRole("dialog");
    expect(within(dialog2).getByLabelText("Email Address")).toHaveValue("");
    teachersView.unmount();

    // AdminOverviewPage surfaces unit KPI errors with Retry Metrics
    let teacherCalls = 0;
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/institution") {
        return jsonResp({ institution: sampleInstitution, academic_units: [deptUnit] }, 200);
      }
      if (url.startsWith("/api/institution/units/11/teachers")) {
        teacherCalls += 1;
        if (teacherCalls === 1) {
          return jsonResp({ detail: "Teachers service timed out" }, 503);
        }
        return jsonResp([], 200);
      }
      return jsonResp([], 200);
    });

    renderAdminView(<AdminOverviewPage />);
    expect(await screen.findByText(/Teachers service timed out/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry Metrics" }));
    await waitFor(() => expect(screen.queryByText(/Teachers service timed out/i)).not.toBeInTheDocument());
  });

  it("prevents pending topmost Dialog dismissal on Escape while keeping normal single Dialog Escape working", async () => {
    const onOuterClose = vi.fn();
    const onInnerClose = vi.fn();

    const { rerender } = render(
      <>
        <Dialog open onClose={onOuterClose} title="Outer">
          <p>Outer body</p>
        </Dialog>
        <Dialog open dismissible={false} onClose={onInnerClose} title="Locked Inner">
          <p>Locked body</p>
        </Dialog>
      </>
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onInnerClose).not.toHaveBeenCalled();
    expect(onOuterClose).not.toHaveBeenCalled();

    rerender(
      <>
        <Dialog open onClose={onOuterClose} title="Outer">
          <p>Outer body</p>
        </Dialog>
        <Dialog open={false} dismissible={false} onClose={onInnerClose} title="Locked Inner">
          <p>Locked body</p>
        </Dialog>
      </>
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onOuterClose).toHaveBeenCalledTimes(1);
  });
});
