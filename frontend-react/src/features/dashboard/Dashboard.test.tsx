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

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/features/notifications/components/NotificationBell", () => ({
  NotificationBell: () => <button type="button" aria-label="Notifications" />,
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
    expect(screen.getByText(/welcome back, dr\.!/i)).toBeInTheDocument();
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
    expect(screen.getByText("Student Workspace")).toBeInTheDocument();
    expect(screen.getByText("Priya Nair")).toBeInTheDocument();
  });

  it("switches StudentDashboard My Learning tabs and displays statistics", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <StudentDashboard data={studentPayload} />
      </MemoryRouter>
    );

    expect(screen.getByText("Operating Systems")).toBeInTheDocument();
    expect(screen.getAllByText("90%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("5 total")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Upcoming" }));
    expect(screen.getAllByText("OS Lab 3").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: "Completed" }));
    expect(screen.getAllByText("DBMS Normalization").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("18 / 20")).toBeInTheDocument();
  });

  it("renders TeacherDashboard empty states when there are no classes, deadlines, or activity", () => {
    render(
      <MemoryRouter>
        <TeacherDashboard data={emptyTeacherPayload} />
      </MemoryRouter>
    );

    expect(screen.getByText("No upcoming deadlines")).toBeInTheDocument();
    expect(screen.getByText("No classes created yet")).toBeInTheDocument();
    expect(screen.getByText("No recent activity")).toBeInTheDocument();
  });
});

