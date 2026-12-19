import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/features/auth/useAuth";
import { ApiError } from "@/lib/api/client";
import { ClassPolicyPanel } from "@/features/policies/components/ClassPolicyPanel";
import { ClassDetailsDialog } from "./ClassDetailsDialog";
import { canTeacherManageClass, isInstitutionalClass, type ClassResponse } from "../types/class";

const mockUseClassStudents = vi.fn();
const mockUseClassSubjects = vi.fn();
const mockUseClassAssignments = vi.fn();
const mockUseCreateClassSubject = vi.fn();
const mockUseClassPolicy = vi.fn();
const mockUseUpdateClassPolicy = vi.fn();

vi.mock("../hooks/useClasses", () => ({
  useClassStudents: (...args: unknown[]) => mockUseClassStudents(...args),
  useClassSubjects: (...args: unknown[]) => mockUseClassSubjects(...args),
  useClassAssignments: (...args: unknown[]) => mockUseClassAssignments(...args),
  useCreateClassSubject: (...args: unknown[]) => mockUseCreateClassSubject(...args),
}));

vi.mock("@/features/policies/hooks/usePolicies", () => ({
  useClassPolicy: (...args: unknown[]) => mockUseClassPolicy(...args),
  useUpdateClassPolicy: (...args: unknown[]) => mockUseUpdateClassPolicy(...args),
}));

function makeTeacherAuth(id = 7): AuthContextValue {
  return {
    status: "authenticated",
    user: {
      id,
      email: "teacher@edu.test",
      full_name: "Prof. Ada Lovelace",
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
}

const institutionalClass: ClassResponse = {
  id: 21,
  name: "CS-401 Algorithms",
  description: "Department of Computer Science",
  join_code: "INST401",
  teacher_id: null,
  teacher_name: null,
  semester_id: 3,
  semester_name: "Fall 2026",
  academic_unit_id: 4,
  student_count: 1,
  assignment_count: 1,
  created_at: "2026-08-01T00:00:00Z",
  updated_at: "2026-08-01T00:00:00Z",
};

const legacyClass: ClassResponse = {
  id: 31,
  name: "LEG-101 Physics",
  description: "Legacy Teacher Course",
  join_code: "LEG101",
  teacher_id: 7,
  teacher_name: "Prof. Ada Lovelace",
  semester_id: null,
  semester_name: null,
  academic_unit_id: null,
  student_count: 1,
  assignment_count: 1,
  created_at: "2026-08-01T00:00:00Z",
  updated_at: "2026-08-01T00:00:00Z",
};

describe("ClassDetailsDialog and ClassPolicyPanel institutional alignment", () => {
  const addSubjectMutate = vi.fn().mockResolvedValue({ id: 99, name: "Compilers", class_id: 31 });
  const updatePolicyMutate = vi.fn().mockResolvedValue({});

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseClassStudents.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        {
          id: 50,
          full_name: "Rohan Verma",
          email: "rohan@edu.test",
          enrolled_at: "2026-08-05T00:00:00Z",
        },
      ],
    });
    mockUseClassSubjects.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        {
          id: 101,
          name: "Algorithms",
          class_id: 21,
          created_at: "2026-08-01T00:00:00Z",
          updated_at: "2026-08-01T00:00:00Z",
        },
      ],
    });
    mockUseClassAssignments.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [],
    });
    mockUseCreateClassSubject.mockReturnValue({
      isPending: false,
      mutateAsync: addSubjectMutate,
    });
    mockUseClassPolicy.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        id: 1,
        class_id: 21,
        require_physical_sign: true,
        block_grading_until_verified: false,
        allow_late: false,
        grace_period_minutes: 15,
        late_penalty_percent: 10,
        resubmission_policy: "approval_only",
        show_public_leaderboard: false,
        leaderboard_top_n: 10,
        created_at: "2026-08-01T00:00:00Z",
        updated_at: "2026-08-01T00:00:00Z",
      },
    });
    mockUseUpdateClassPolicy.mockReturnValue({
      isPending: false,
      mutateAsync: updatePolicyMutate,
    });
  });

  it("identifies institutional mode via academic_unit_id and fails closed when unowned", () => {
    expect(isInstitutionalClass(institutionalClass)).toBe(true);
    expect(isInstitutionalClass(legacyClass)).toBe(false);
    expect(isInstitutionalClass({ academic_unit_id: null })).toBe(false);
    expect(canTeacherManageClass(institutionalClass, 7)).toBe(false);
    expect(canTeacherManageClass(legacyClass, 7)).toBe(true);
    expect(canTeacherManageClass(legacyClass, 99)).toBe(false);
    expect(canTeacherManageClass({ academic_unit_id: null, teacher_id: null }, 7)).toBe(false);
  });

  it("hides Add Subject and renders read-only policy for institutional classes while preserving roster and assigned subjects", () => {
    render(
      <AuthContext.Provider value={makeTeacherAuth(7)}>
        <MemoryRouter>
          <ClassDetailsDialog cls={institutionalClass} isTeacher onClose={vi.fn()} />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(screen.getByText("Institution Managed")).toBeInTheDocument();
    expect(screen.getByText("Assigned Subjects (1)")).toBeInTheDocument();
    expect(screen.getByText("Algorithms")).toBeInTheDocument();
    expect(screen.getByText("Rohan Verma")).toBeInTheDocument();
    expect(screen.queryByLabelText(/new subject name/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /add subject/i })).not.toBeInTheDocument();

    expect(screen.getByText("Read-Only")).toBeInTheDocument();
    expect(
      screen.getByText(/institutional class policy is managed by your institution administrator/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save policy/i })).not.toBeInTheDocument();
  });

  it("preserves Add Subject and editable policy for legacy Teacher-owned classes", async () => {
    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={makeTeacherAuth(7)}>
        <MemoryRouter>
          <ClassDetailsDialog cls={legacyClass} isTeacher onClose={vi.fn()} />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(screen.getByText("Subjects (1)")).toBeInTheDocument();
    const subjectInput = screen.getByLabelText(/new subject name/i);
    await user.type(subjectInput, "Compilers");
    await user.click(screen.getByRole("button", { name: /add subject/i }));
    expect(addSubjectMutate).toHaveBeenCalledWith("Compilers");

    const savePolicyBtn = screen.getByRole("button", { name: /save policy/i });
    expect(savePolicyBtn).toBeInTheDocument();
    await user.click(savePolicyBtn);
    expect(updatePolicyMutate).toHaveBeenCalledTimes(1);
  });

  it("renders graceful 403/reassignment error states in ClassDetailsDialog and ClassPolicyPanel", () => {
    mockUseClassSubjects.mockReturnValue({
      isLoading: false,
      isError: true,
      error: new ApiError("Access denied.", 403),
      refetch: vi.fn(),
    });
    mockUseClassPolicy.mockReturnValue({
      isLoading: false,
      isError: true,
      error: new ApiError("Access denied: You are not assigned to this class.", 403),
      refetch: vi.fn(),
    });

    render(
      <AuthContext.Provider value={makeTeacherAuth(7)}>
        <MemoryRouter>
          <ClassDetailsDialog cls={institutionalClass} isTeacher onClose={vi.fn()} />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(
      screen.getByText(/you are not assigned to this class or its subjects/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/you no longer have permission to view this class policy/i)
    ).toBeInTheDocument();
  });

  it("handles loading and empty subject/student states on ClassPolicyPanel and ClassDetailsDialog", () => {
    mockUseClassSubjects.mockReturnValue({ isLoading: false, isError: false, data: [] });
    mockUseClassStudents.mockReturnValue({ isLoading: false, isError: false, data: [] });
    mockUseClassPolicy.mockReturnValue({ isLoading: true, isError: false, data: undefined });

    const { rerender } = render(
      <AuthContext.Provider value={makeTeacherAuth(7)}>
        <MemoryRouter>
          <ClassDetailsDialog cls={institutionalClass} isTeacher onClose={vi.fn()} />
        </MemoryRouter>
      </AuthContext.Provider>
    );

    expect(
      screen.getByText(/no subjects are currently assigned to you in this class/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/no students enrolled yet/i)).toBeInTheDocument();
    expect(screen.getByText(/loading class policy/i)).toBeInTheDocument();

    mockUseClassPolicy.mockReturnValue({ isLoading: false, isError: false, data: null });
    rerender(
      <AuthContext.Provider value={makeTeacherAuth(7)}>
        <MemoryRouter>
          <ClassPolicyPanel classId={21} isTeacher isInstitutional />
        </MemoryRouter>
      </AuthContext.Provider>
    );
    expect(screen.getByText("System Defaults")).toBeInTheDocument();
    expect(screen.getByText("Read-Only")).toBeInTheDocument();
  });
});
