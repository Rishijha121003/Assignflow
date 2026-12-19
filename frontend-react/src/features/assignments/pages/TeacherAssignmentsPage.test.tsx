import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import type { AssignmentResponse, ClassOption } from "../types/assignment";
import { TeacherAssignmentsPage } from "./TeacherAssignmentsPage";

const mockUseAssignmentsList = vi.fn();
const mockUseAssignmentClasses = vi.fn();
const mockUseTeachingAssignments = vi.fn();
const mockUseInstitutionOverview = vi.fn();
const mockPublishMutate = vi.fn();
const mockDeleteMutate = vi.fn();
let capturedFormProps: Record<string, unknown> | null = null;

vi.mock("../hooks/useAssignments", () => ({
  useAssignmentsList: (...args: unknown[]) => mockUseAssignmentsList(...args),
  useAssignmentClasses: (...args: unknown[]) => mockUseAssignmentClasses(...args),
  usePublishAssignment: () => ({ isPending: false, mutateAsync: mockPublishMutate }),
  useDeleteAssignment: () => ({ isPending: false, mutateAsync: mockDeleteMutate }),
}));

vi.mock("@/features/institution/hooks/useInstitution", () => ({
  useTeachingAssignments: (...args: unknown[]) => mockUseTeachingAssignments(...args),
  useInstitutionOverview: (...args: unknown[]) => mockUseInstitutionOverview(...args),
}));

vi.mock("../components/AssignmentFormDialog", () => ({
  AssignmentFormDialog: (props: Record<string, unknown>) => {
    capturedFormProps = props;
    return props.open ? <div data-testid="assignment-form-dialog">Form Open</div> : null;
  },
}));

vi.mock("../components/AssignmentSubmissionsDialog", () => ({
  AssignmentSubmissionsDialog: () => null,
}));

const baseAssignments: AssignmentResponse[] = [
  {
    id: 1,
    title: "Compiler Lab 1",
    subject: "Compilers",
    subject_id: 101,
    description: "Build lexer",
    unit: 2,
    class_id: 10,
    class_name: "CS-A",
    semester_id: 5,
    assignment_type: "Lab",
    due_date: "2026-12-01T12:00:00Z",
    max_marks: 100,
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
    submission_count: 5,
    total_students: 20,
    status: "active",
    has_attachment: true,
    download_url: "/api/assignments/1/download",
    file_name: "compiler_lab_1.pdf",
    file_size: 2048,
  },
  {
    id: 2,
    title: "Theory Quiz",
    subject: "Automata",
    subject_id: 102,
    description: "DFA",
    unit: 1,
    class_id: 10,
    class_name: "CS-A",
    semester_id: 5,
    assignment_type: "Quiz",
    due_date: "2026-12-05T12:00:00Z",
    max_marks: 20,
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
    submission_count: 0,
    total_students: 20,
    status: "draft",
    has_attachment: false,
    download_url: null,
    file_name: null,
    file_size: null,
  },
];

const baseClasses: ClassOption[] = [
  {
    id: 10,
    name: "CS-A",
    description: null,
    join_code: "CSA10",
    teacher_id: null,
    teacher_name: null,
    semester_id: 5,
    academic_unit_id: 2,
    student_count: 20,
    assignment_count: 2,
  },
  {
    id: 11,
    name: "CS-B",
    description: null,
    join_code: "CSB11",
    teacher_id: null,
    teacher_name: null,
    semester_id: 5,
    academic_unit_id: 2,
    student_count: 25,
    assignment_count: 0,
  },
];

const baseTeachingAssignments = [
  {
    id: 1,
    class_id: 10,
    class_name: "CS-A",
    subject_id: 101,
    subject_name: "Compilers",
    teacher_id: 7,
    teacher_name: "Prof. Ada",
    teacher_email: "ada@edu.test",
    assigned_by_id: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 2,
    class_id: 10,
    class_name: "CS-A",
    subject_id: 102,
    subject_name: "Automata",
    teacher_id: 7,
    teacher_name: "Prof. Ada",
    teacher_email: "ada@edu.test",
    assigned_by_id: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-search">{loc.search}</div>;
}

describe("TeacherAssignmentsPage alignment and deep linking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedFormProps = null;
    mockUseAssignmentsList.mockReturnValue({
      isLoading: false,
      isError: false,
      data: baseAssignments,
    });
    mockUseAssignmentClasses.mockReturnValue({
      isLoading: false,
      isError: false,
      data: baseClasses,
    });
    mockUseTeachingAssignments.mockReturnValue({
      isLoading: false,
      isError: false,
      data: baseTeachingAssignments,
    });
    mockUseInstitutionOverview.mockReturnValue({
      isLoading: false,
      isError: false,
      data: { institution: null, academic_units: [] },
    });
  });

  it("renders Question PDF download on mobile cards when download_url exists and calls downloadAuthenticatedFile", async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(apiClient, "downloadAuthenticatedFile")
      .mockResolvedValue("compiler_lab_1.pdf");

    render(<TeacherAssignmentsPage />);

    const pdfButtons = screen.getAllByRole("button", { name: /question pdf/i });
    expect(pdfButtons).toHaveLength(1);

    await user.click(pdfButtons[0]);
    expect(downloadSpy).toHaveBeenCalledWith("/api/assignments/1/download", "compiler_lab_1.pdf");
  });

  it("initializes class and subject filters from dashboard URL deep links and syncs filter changes", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/assignments?class_id=10&subject_id=101"]}>
        <Routes>
          <Route
            path="/assignments"
            element={
              <>
                <TeacherAssignmentsPage />
                <LocationEcho />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/filter by class/i)).toHaveValue("10");
      expect(screen.getByLabelText(/filter by subject/i)).toHaveValue("id:101");
    });

    expect(screen.getAllByText("Compiler Lab 1").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Theory Quiz")).not.toBeInTheDocument();
    expect(capturedFormProps?.defaultClassId).toBe("10");
    expect(capturedFormProps?.defaultSubjectId).toBe("101");

    await user.selectOptions(screen.getByLabelText(/filter by subject/i), "id:102");
    expect(screen.getAllByText("Theory Quiz").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Compiler Lab 1")).not.toBeInTheDocument();
    expect(screen.getByTestId("location-search")).toHaveTextContent("?class_id=10&subject_id=102");
  });

  it("rejects unauthorized or invalid deep-link subject_id safely without exposing it in filters", async () => {
    render(
      <MemoryRouter initialEntries={["/assignments?class_id=10&subject_id=999"]}>
        <TeacherAssignmentsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/invalid or not assigned to you/i);
    });

    expect(screen.getByLabelText(/filter by class/i)).toHaveValue("10");
    expect(screen.getByLabelText(/filter by subject/i)).toHaveValue("all");
    expect(
      screen.queryByRole("option", { name: /999/i })
    ).not.toBeInTheDocument();
    expect(capturedFormProps?.defaultSubjectId).toBeUndefined();
    expect(screen.getAllByText("Compiler Lab 1").length).toBeGreaterThanOrEqual(1);
  });

  it("displays a clear error banner when publishing a revoked assignment returns 403", async () => {
    const user = userEvent.setup();
    mockPublishMutate.mockRejectedValueOnce(
      new ApiError("Access denied: You are not assigned to this class subject.", 403)
    );

    render(
      <MemoryRouter initialEntries={["/assignments"]}>
        <TeacherAssignmentsPage />
      </MemoryRouter>
    );

    const publishButtons = screen.getAllByRole("button", { name: /publish/i });
    await user.click(publishButtons[0]);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /not assigned to this class subject/i
    );
  });
});

