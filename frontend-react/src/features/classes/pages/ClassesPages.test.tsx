import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ClassResponse } from "../types/class";
import { StudentClassesPage } from "./StudentClassesPage";
import { TeacherClassesPage } from "./TeacherClassesPage";

const mockClasses: ClassResponse[] = [
  {
    id: 1,
    name: "CSE 3A — Compilers",
    description: "Lexing and Parsing",
    semester_id: 5,
    semester_name: "Sem 5",
    teacher_id: 1,
    academic_unit_id: null,
    join_code: "COMP3A",
    student_count: 32,
    assignment_count: 4,
    teacher_name: "Dr. Jane Foster",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 2,
    name: "CSE 3B — Operating Systems",
    description: "Scheduling and Memory",
    semester_id: 6,
    semester_name: "Sem 6",
    teacher_id: 2,
    academic_unit_id: null,
    join_code: "OS3B99",
    student_count: 28,
    assignment_count: 3,
    teacher_name: "Prof. Rao",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const mockSemesters = [
  { id: 5, name: "Sem 5" },
  { id: 6, name: "Sem 6" },
];

const mockUseClassesList = vi.fn();
const mockUseSemestersList = vi.fn();
const mockUseInstitutionOverview = vi.fn();

vi.mock("../hooks/useClasses", () => ({
  useClassesList: (...args: unknown[]) => mockUseClassesList(...args),
  useSemestersList: (...args: unknown[]) => mockUseSemestersList(...args),
  useDeleteClass: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("@/features/institution/hooks/useInstitution", () => ({
  useInstitutionOverview: (...args: unknown[]) => mockUseInstitutionOverview(...args),
}));

vi.mock("../components/ClassDetailsDialog", () => ({
  ClassDetailsDialog: ({ cls }: { cls: { name: string } | null }) =>
    cls ? <div data-testid="class-details-dialog">{cls.name}</div> : null,
}));

vi.mock("../components/ClassFormDialog", () => ({
  ClassFormDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="class-form-dialog">Class Form</div> : null,
}));

vi.mock("../components/JoinClassDialog", () => ({
  JoinClassDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="join-class-dialog">Join Class</div> : null,
}));

describe("TeacherClassesPage and StudentClassesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseClassesList.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: mockClasses,
    });
    mockUseSemestersList.mockReturnValue({
      data: mockSemesters,
    });
    mockUseInstitutionOverview.mockReturnValue({
      data: { institution: null, academic_units: [] },
      isLoading: false,
      isError: false,
    });
  });
  it("supports search, semester filtering, copy invite code, and dialog triggers on TeacherClassesPage", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(
      <MemoryRouter>
        <TeacherClassesPage />
      </MemoryRouter>
    );

    expect(screen.getByText("CSE 3A — Compilers")).toBeInTheDocument();
    expect(screen.getByText("CSE 3B — Operating Systems")).toBeInTheDocument();

    // Filter by semester
    await user.selectOptions(screen.getByLabelText(/filter by semester/i), "5");
    expect(screen.getByText("CSE 3A — Compilers")).toBeInTheDocument();
    expect(screen.queryByText("CSE 3B — Operating Systems")).not.toBeInTheDocument();

    // Copy invite code
    await user.click(screen.getByTitle("Copy invite code"));
    expect(writeTextMock).toHaveBeenCalledWith("COMP3A");

    // Open ClassDetailsDialog
    await user.click(screen.getByRole("button", { name: /students & details/i }));
    expect(screen.getByTestId("class-details-dialog")).toHaveTextContent("CSE 3A — Compilers");

    // Open ClassFormDialog
    await user.click(screen.getByRole("button", { name: /create class/i }));
    expect(screen.getByTestId("class-form-dialog")).toBeInTheDocument();
  });

  it("supports search and dialog triggers on StudentClassesPage", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <StudentClassesPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/search enrolled classes/i), "Rao");
    expect(screen.queryByText("CSE 3A — Compilers")).not.toBeInTheDocument();
    expect(screen.getByText("CSE 3B — Operating Systems")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /class details/i }));
    expect(screen.getByTestId("class-details-dialog")).toHaveTextContent(
      "CSE 3B — Operating Systems"
    );

    await user.click(screen.getByRole("button", { name: /join class/i }));
    expect(screen.getByTestId("join-class-dialog")).toBeInTheDocument();
  });

  it("hides Create/Edit/Delete controls for institutional classes on TeacherClassesPage", async () => {
    const user = userEvent.setup();
    const institutionalClasses: ClassResponse[] = [
      {
        id: 10,
        name: "CS-401 Institutional",
        description: "Department of Computer Science",
        semester_id: 5,
        semester_name: "Sem 5",
        teacher_id: null,
        academic_unit_id: 2,
        join_code: "INST401",
        student_count: 40,
        assignment_count: 2,
        teacher_name: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];
    mockUseClassesList.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: institutionalClasses,
    });

    render(
      <MemoryRouter>
        <TeacherClassesPage />
      </MemoryRouter>
    );

    expect(mockUseInstitutionOverview).toHaveBeenCalledWith(false);
    expect(screen.getByText("Assigned Classes")).toBeInTheDocument();
    expect(screen.getByText("Institution Managed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create class/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit cs-401 institutional/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete cs-401 institutional/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /students & details/i }));
    expect(screen.getByTestId("class-details-dialog")).toHaveTextContent("CS-401 Institutional");
  });

  it("removes Create Class empty-state prompt for institutional teachers with zero assigned classes", () => {
    mockUseClassesList.mockReturnValue({
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: [],
    });
    mockUseInstitutionOverview.mockReturnValue({
      data: {
        institution: {
          id: 1,
          name: "Tech Univ",
          code: "TU",
          is_singleton: true,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
        academic_units: [],
      },
      isLoading: false,
      isError: false,
    });

    render(
      <MemoryRouter>
        <TeacherClassesPage />
      </MemoryRouter>
    );

    expect(mockUseInstitutionOverview).toHaveBeenCalledWith(true);
    expect(screen.getByText("No assigned classes yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /create class/i })).not.toBeInTheDocument();
  });

  it("renders loading and 403 error states on TeacherClassesPage", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();

    mockUseClassesList.mockReturnValueOnce({
      isLoading: true,
      isError: false,
      data: undefined,
    });
    const { rerender } = render(
      <MemoryRouter>
        <TeacherClassesPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/loading classes/i)).toBeInTheDocument();

    mockUseClassesList.mockReturnValueOnce({
      isLoading: false,
      isError: true,
      error: new ApiError("Access denied.", 403),
      refetch,
    });
    rerender(
      <MemoryRouter>
        <TeacherClassesPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/access restricted/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

