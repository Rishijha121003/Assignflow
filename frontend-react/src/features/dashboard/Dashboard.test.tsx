import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { StudentDashboardResponse, TeacherDashboardResponse } from "@/types/dashboard";
import { DashboardPage } from "./DashboardPage";
import { StudentDashboard } from "./StudentDashboard";
import { TeacherDashboard } from "./TeacherDashboard";

const mockUseAuth = vi.fn();
const mockUseDashboardData = vi.fn();
const mockUseSemesters = vi.fn();
const mockUseInstitutionOverview = vi.fn();
const mockUseAssignmentsList = vi.fn();

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/features/notifications/components/NotificationBell", () => ({
  NotificationBell: () => <button type="button" aria-label="Notifications" />,
}));

vi.mock("@/features/semesters/hooks/useSemesters", () => ({
  useSemesters: (...args: unknown[]) => mockUseSemesters(...args),
}));

vi.mock("@/features/institution/hooks/useInstitution", () => ({
  useInstitutionOverview: (...args: unknown[]) => mockUseInstitutionOverview(...args),
}));

vi.mock("@/features/assignments/hooks/useAssignments", () => ({
  useAssignmentsList: (...args: unknown[]) => mockUseAssignmentsList(...args),
}));

vi.mock("./dashboardApi", () => ({
  useDashboardData: (...args: unknown[]) => mockUseDashboardData(...args),
}));

const teacherPayload: TeacherDashboardResponse = {
  role: "teacher",
  user: {
    id: 1,
    full_name: "Dr. Jane Foster",
    email: "jane@college.edu",
    role: "teacher",
  },
  metrics: {
    total_assignments: 6,
    active_assignments: 3,
    total_students: 45,
    pending_grading: 4,
    graded_draft: 1,
    released: 10,
  },
  recent_submissions: [
    {
      id: 11,
      student_name: "Aarav Patel",
      student_email: "aarav@college.edu",
      assignment_title: "Compiler Lab 1",
      class_name: "CS-301",
      submitted_at: "2026-11-28T10:00:00Z",
      relative_time: "2h ago",
      is_late: false,
      status: "Submitted",
      submission_status: "submitted",
    },
  ],
  submissions_overview: {
    ungraded: 4,
    draft: 1,
    released: 10,
    graded: 11,
    pending: 4,
    late: 0,
    total: 15,
  },
  my_classes: [
    {
      id: 101,
      name: "CS-301 Compilers",
      description: "Autumn Semester",
      student_count: 45,
      assignment_count: 6,
      join_code: "COMP301",
    },
  ],
  upcoming_deadlines: [
    {
      id: 201,
      title: "Parser Project",
      class_name: "CS-301 Compilers",
      due_date: "2026-12-10T18:00:00Z",
      days_left: 5,
    },
  ],
  grading_queue: [],
};

const emptyTeacherPayload: TeacherDashboardResponse = {
  ...teacherPayload,
  metrics: {
    total_assignments: 0,
    active_assignments: 0,
    total_students: 0,
    pending_grading: 0,
    graded_draft: 0,
    released: 0,
  },
  recent_submissions: [],
  submissions_overview: {
    ungraded: 0,
    draft: 0,
    released: 0,
    graded: 0,
    pending: 0,
    late: 0,
    total: 0,
  },
  my_classes: [],
  upcoming_deadlines: [],
};

const studentPayload: StudentDashboardResponse = {
  role: "student",
  user: {
    id: 2,
    full_name: "Priya Nair",
    email: "priya@college.edu",
    role: "student",
  },
  metrics: {
    total_assignments: 5,
    pending: 2,
    submitted: 3,
    overdue: 0,
    pending_review: 1,
    released: 2,
  },
  upcoming_assignments: [
    {
      id: 301,
      title: "OS Lab 3",
      class_name: "CS-202",
      teacher_name: "Prof. Rao",
      due_date: "2026-12-08T18:00:00Z",
      days_left: 3,
    },
  ],
  submission_status: {
    pending: 2,
    submitted: 3,
    overdue: 0,
    pending_review: 1,
    released: 2,
    total: 5,
  },
  recently_submitted: [
    {
      id: 401,
      assignment_id: 299,
      assignment_title: "DBMS Normalization",
      class_name: "CS-204",
      submitted_at: "2026-11-20T12:00:00Z",
      is_late: false,
      status: "Released",
      review_status: "released",
      grade: 18,
      max_marks: 20,
      feedback: "Well structured.",
      resubmission_allowed: false,
      resubmission_deadline: null,
      resubmission_note: null,
      attempt_number: 1,
    },
  ],
  my_classes: [
    {
      id: 102,
      name: "Operating Systems",
      description: "Core CS",
      teacher_name: "Prof. Rao",
    },
  ],
};

describe("DashboardPage, TeacherDashboard, and StudentDashboard", () => {
  it("renders loading, error/retry, and empty states on DashboardPage", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockUseAuth.mockReturnValue({ user: { id: 1, role: "teacher" } });
    mockUseSemesters.mockReturnValue({ data: [], isLoading: false, isError: false });
    mockUseInstitutionOverview.mockReturnValue({
      data: { institution: null, academic_units: [] },
      isLoading: false,
      isSuccess: true,
      isError: false,
    });
    mockUseAssignmentsList.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    mockUseDashboardData.mockReturnValueOnce({ isLoading: true, isError: false });
    const { rerender } = render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/loading your assignflow dashboard/i)).toBeInTheDocument();

    mockUseDashboardData.mockReturnValueOnce({
      isLoading: false,
      isError: true,
      error: new Error("Network timeout"),
      refetch,
    });
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText("Network timeout")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(refetch).toHaveBeenCalledTimes(1);

    mockUseDashboardData.mockReturnValueOnce({
      isLoading: false,
      isError: false,
      data: undefined,
    });
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/dashboard unavailable/i)).toBeInTheDocument();
  });

  it("renders TeacherDashboard or StudentDashboard based on payload role", () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: "teacher" } });
    mockUseDashboardData.mockReturnValueOnce({
      isLoading: false,
      isError: false,
      data: teacherPayload,
    });

    const { rerender } = render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/welcome back, dr\. foster!/i)).toBeInTheDocument();
    expect(screen.getByText("Parser Project")).toBeInTheDocument();

    mockUseAuth.mockReturnValue({ user: { id: 2, role: "student" } });
    mockUseDashboardData.mockReturnValueOnce({
      isLoading: false,
      isError: false,
      data: studentPayload,
    });
    rerender(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByText("Your Learning Space")).toBeInTheDocument();
    expect(screen.getByText("2 Tasks Pending")).toBeInTheDocument();
    expect(screen.getByText(/hey, priya!/i)).toBeInTheDocument();
    expect(screen.getByText("Ready to make today productive?")).toBeInTheDocument();
    expect(screen.getByText("Your Next Task")).toBeInTheDocument();
    expect(screen.getByText("Submission Pending")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view assignment/i })).toHaveAttribute(
      "href",
      "/assignments"
    );
    expect(screen.getByText("Your academic journey, one task at a time.")).toBeInTheDocument();
  });

  it("filters StudentDashboard upcoming items and displays progress & released feedback", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <StudentDashboard data={studentPayload} />
      </MemoryRouter>
    );

    expect(screen.getByText("Operating Systems")).toBeInTheDocument();
    expect(screen.getByText(/avg 90%/i)).toBeInTheDocument();
    expect(screen.getByText("3 of 5 Completed")).toBeInTheDocument();
    expect(screen.getAllByText("OS Lab 3").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("DBMS Normalization").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("18/20")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Due Soon" }));
    expect(screen.getAllByText("OS Lab 3").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("tab", { name: "Upcoming" }));
    expect(screen.getByText("Nothing in this filter")).toBeInTheDocument();
  });

  it("enriches StudentDashboard next task with real subject and handles zero pending tasks", () => {
    const { rerender } = render(
      <MemoryRouter>
        <StudentDashboard
          data={studentPayload}
          assignments={[
            {
              id: 301,
              title: "OS Lab 3",
              subject: "Operating Systems",
              description: null,
              due_date: "2026-12-08T18:00:00Z",
              status: "active",
              class_id: 102,
              class_name: "CS-202",
              semester_id: 1,
              subject_id: 12,
              assignment_type: "assignment",
              max_marks: 100,
              unit: 1,
              grace_period_minutes: 0,
              allow_late: true,
              late_penalty_percent: 0,
              resubmission_policy: "allowed",
              override_require_physical_sign: null,
              override_block_grading_until_verified: null,
              override_allow_late: null,
              override_grace_period_minutes: null,
              override_late_penalty_percent: null,
              override_resubmission_policy: null,
              created_at: "2026-11-01T00:00:00Z",
              updated_at: "2026-11-01T00:00:00Z",
              created_by_id: 1,
              file_name: null,
              file_size: null,
              submission_count: 1,
              total_students: 30,
              has_attachment: false,
              download_url: null,
            },
          ]}
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/CS-202 · Operating Systems · Due/i)).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <StudentDashboard
          data={{
            ...studentPayload,
            metrics: { ...studentPayload.metrics, pending: 0, overdue: 0 },
            submission_status: {
              ...studentPayload.submission_status,
              pending: 0,
              overdue: 0,
            },
            upcoming_assignments: [],
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("All Caught Up")).toBeInTheDocument();
    expect(screen.getByText("All caught up!")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view assignments/i })).toHaveAttribute(
      "href",
      "/assignments"
    );
  });

  it("renders TeacherDashboard empty states when there are no classes, deadlines, or activity", () => {
    render(
      <MemoryRouter>
        <TeacherDashboard data={emptyTeacherPayload} />
      </MemoryRouter>
    );

    expect(screen.getByText("No upcoming deadlines")).toBeInTheDocument();
    expect(screen.getByText("No classes created yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /create class/i })).toBeInTheDocument();
    expect(screen.getByText("No recent activity")).toBeInTheDocument();
    expect(screen.getByText(/all caught up — no pending submissions/i)).toBeInTheDocument();
  });

  it("renders real assignments with Grade Now / View CTAs and Teaching Insights metrics", () => {
    render(
      <MemoryRouter>
        <TeacherDashboard
          data={teacherPayload}
          assignments={[
            {
              id: 701,
              title: "Graph Lab 1",
              subject: "Algorithms",
              description: null,
              due_date: new Date(Date.now() + 86400000).toISOString(),
              status: "active",
              class_id: 101,
              class_name: "CS-301 Compilers",
              semester_id: 10,
              subject_id: 501,
              assignment_type: "assignment",
              max_marks: 100,
              unit: 1,
              grace_period_minutes: 0,
              allow_late: true,
              late_penalty_percent: 0,
              resubmission_policy: "allowed",
              override_require_physical_sign: null,
              override_block_grading_until_verified: null,
              override_allow_late: null,
              override_grace_period_minutes: null,
              override_late_penalty_percent: null,
              override_resubmission_policy: null,
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
              created_by_id: 1,
              file_name: null,
              file_size: null,
              submission_count: 5,
              total_students: 45,
              has_attachment: false,
              download_url: null,
            },
            {
              id: 702,
              title: "OS Scheduling Notes",
              subject: "OS",
              description: null,
              due_date: new Date(Date.now() + 6 * 86400000).toISOString(),
              status: "active",
              class_id: 102,
              class_name: "CS-302",
              semester_id: 10,
              subject_id: 502,
              assignment_type: "assignment",
              max_marks: 50,
              unit: 2,
              grace_period_minutes: 0,
              allow_late: true,
              late_penalty_percent: 0,
              resubmission_policy: "allowed",
              override_require_physical_sign: null,
              override_block_grading_until_verified: null,
              override_allow_late: null,
              override_grace_period_minutes: null,
              override_late_penalty_percent: null,
              override_resubmission_policy: null,
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
              created_by_id: 1,
              file_name: null,
              file_size: null,
              submission_count: 0,
              total_students: 30,
              has_attachment: false,
              download_url: null,
            },
          ]}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Graph Lab 1")).toBeInTheDocument();
    expect(screen.getByText("OS Scheduling Notes")).toBeInTheDocument();
    expect(screen.getByText("5 Submissions")).toBeInTheDocument();
    expect(screen.getByText("0 Submissions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /grade now/i })).toHaveAttribute(
      "href",
      "/submissions?assignment_id=701"
    );
    expect(screen.getByRole("link", { name: /^view$/i })).toHaveAttribute(
      "href",
      "/assignments?class_id=102&subject_id=502"
    );
    expect(screen.getByText("Teaching Insights")).toBeInTheDocument();
    expect(screen.getByText("45")).toBeInTheDocument();
    expect(screen.getByText("73%")).toBeInTheDocument();
    expect(screen.queryByText(/4\.8\/5/i)).not.toBeInTheDocument();
  });

  it("removes Create Class prompts and renders institutional empty state when institution exists with zero assignments", () => {
    mockUseAuth.mockReturnValue({ user: { id: 1, role: "teacher" } });
    mockUseDashboardData.mockReturnValue({
      isLoading: false,
      isError: false,
      data: emptyTeacherPayload,
    });
    mockUseSemesters.mockReturnValue({ data: [], isLoading: false, isError: false });
    mockUseInstitutionOverview.mockReturnValue({
      data: {
        institution: {
          id: 1,
          name: "AssignFlow Tech",
          code: "AFT",
          is_singleton: true,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
        academic_units: [],
      },
      isLoading: false,
      isSuccess: true,
      isError: false,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(mockUseInstitutionOverview).toHaveBeenCalledWith(true);
    expect(mockUseSemesters).toHaveBeenCalledWith(undefined, false);
    expect(screen.getByText("No teaching assignments yet")).toBeInTheDocument();
    expect(screen.getByText("No classes assigned yet")).toBeInTheDocument();
    expect(screen.queryByText("No classes created yet")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /create class/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /create assignment/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^assignments$/i })).toHaveAttribute("href", "/assignments");
    expect(screen.getByRole("link", { name: /^submissions$/i })).toHaveAttribute("href", "/submissions");
    expect(screen.queryByRole("link", { name: /admin/i })).not.toBeInTheDocument();
  });

  it("renders institutional teaching assignments, semester names, class subjects, and grading queue without redundant overview requests", () => {
    const institutionalPayload: TeacherDashboardResponse = {
      ...teacherPayload,
      metrics: {
        ...teacherPayload.metrics,
        pending_grading: 2,
      },
      my_classes: [
        {
          id: 101,
          name: "CSE-A",
          description: "Department of CSE",
          student_count: 42,
          assignment_count: 3,
          join_code: "CSEA26",
          subjects: ["Algorithms", "Compilers"],
        },
      ],
      assigned_class_subjects: [
        {
          class_id: 101,
          class_name: "CSE-A",
          join_code: "CSEA26",
          semester_id: 10,
          academic_unit_id: 3,
          subject_id: 501,
          subject_name: "Algorithms",
          student_count: 42,
          assignment_count: 2,
        },
        {
          class_id: 101,
          class_name: "CSE-A",
          join_code: "CSEA26",
          semester_id: null,
          academic_unit_id: 3,
          subject_id: 502,
          subject_name: "Compilers",
          student_count: 42,
          assignment_count: 1,
        },
      ],
      grading_queue: [
        {
          id: 901,
          assignment_id: 201,
          assignment_title: "Graph Traversal HW",
          class_name: "CSE-A",
          student_name: "Rohan Verma",
          student_email: "rohan@college.edu",
          submitted_at: "2026-12-01T09:00:00Z",
          relative_time: "1 hour ago",
          status: "reevaluation_requested",
          is_late: false,
          needs_reevaluation: true,
        },
      ],
    };

    mockUseAuth.mockReturnValue({ user: { id: 1, role: "teacher" } });
    mockUseDashboardData.mockReturnValue({
      isLoading: false,
      isError: false,
      data: institutionalPayload,
    });
    mockUseSemesters.mockReturnValue({
      data: [
        {
          id: 10,
          name: "Fall 2026",
          academic_year: "2026-27",
          start_date: "2026-08-01",
          end_date: "2026-12-20",
          status: "active",
          program: "B.Tech CSE",
          teacher_id: 1,
          teacher_name: "Dr. Jane Foster",
          subject_count: 1,
          student_count: 42,
          assignment_count: 3,
          submission_count: 10,
          completion_rate: 80,
          is_finalized: false,
          finalized_at: null,
          finalized_by_id: null,
          created_at: "2026-08-01T00:00:00Z",
          updated_at: "2026-08-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
    });
    mockUseInstitutionOverview.mockReturnValue({
      data: undefined,
      isLoading: false,
      isSuccess: false,
      isError: false,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(mockUseSemesters).toHaveBeenCalledWith(undefined, true);
    expect(mockUseInstitutionOverview).toHaveBeenCalledWith(false);
    expect(screen.getByText("My Teaching Assignments")).toBeInTheDocument();
    expect(screen.getByText("Assigned Classes")).toBeInTheDocument();
    expect(screen.getByText("2 subjects")).toBeInTheDocument();
    expect(screen.getAllByText("Algorithms").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Compilers").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Fall 2026")).toBeInTheDocument();
    expect(screen.getByText(/2 assignments/i)).toBeInTheDocument();

    const assignmentLinks = screen.getAllByRole("link", { name: /^assignments$/i });
    expect(
      assignmentLinks.some(
        (el) => el.getAttribute("href") === "/assignments?class_id=101&subject_id=501"
      )
    ).toBe(true);

    const submissionLinks = screen.getAllByRole("link", { name: /^submissions$/i });
    expect(
      submissionLinks.some((el) => el.getAttribute("href") === "/submissions?class_id=101")
    ).toBe(true);

    expect(screen.getByText("Pending Grading Queue")).toBeInTheDocument();
    expect(screen.getByText(/rohan verma/i)).toBeInTheDocument();
    expect(screen.getByText("Re-eval")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /rohan verma.*graph traversal hw/i })
    ).toHaveAttribute("href", "/submissions?assignment_id=201");
  });
});

