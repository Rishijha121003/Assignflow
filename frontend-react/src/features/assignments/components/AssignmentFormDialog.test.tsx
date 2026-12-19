import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ClassSubjectTeacherResponse } from "@/features/institution/types/institution";
import type { AssignmentResponse, ClassOption } from "../types/assignment";
import { AssignmentFormDialog } from "./AssignmentFormDialog";

const mockCreateMutate = vi.fn();
const mockUpdateMutate = vi.fn();
const mockUseClassPolicy = vi.fn();

vi.mock("../hooks/useAssignments", () => ({
  useCreateAssignment: () => ({ isPending: false, mutateAsync: mockCreateMutate }),
  useUpdateAssignment: () => ({ isPending: false, mutateAsync: mockUpdateMutate }),
}));

vi.mock("@/features/policies/hooks/usePolicies", () => ({
  useClassPolicy: (...args: unknown[]) => mockUseClassPolicy(...args),
}));

const instClasses: ClassOption[] = [
  {
    id: 10,
    name: "CS-401",
    description: null,
    join_code: "CS401",
    teacher_id: null,
    teacher_name: null,
    semester_id: 5,
    academic_unit_id: 2,
    student_count: 30,
    assignment_count: 1,
  },
  {
    id: 11,
    name: "CS-402",
    description: null,
    join_code: "CS402",
    teacher_id: null,
    teacher_name: null,
    semester_id: 5,
    academic_unit_id: 2,
    student_count: 25,
    assignment_count: 0,
  },
];

const cstRows: ClassSubjectTeacherResponse[] = [
  {
    id: 1,
    class_id: 10,
    class_name: "CS-401",
    subject_id: 501,
    subject_name: "Algorithms",
    teacher_id: 7,
    teacher_name: "Prof. Ada",
    teacher_email: "ada@edu.test",
    assigned_by_id: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 2,
    class_id: 11,
    class_name: "CS-402",
    subject_id: 503,
    subject_name: "Operating Systems",
    teacher_id: 7,
    teacher_name: "Prof. Ada",
    teacher_email: "ada@edu.test",
    assigned_by_id: 1,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("AssignmentFormDialog institutional & legacy workflows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateMutate.mockResolvedValue({ id: 100 });
    mockUpdateMutate.mockResolvedValue({ id: 100 });
    mockUseClassPolicy.mockReturnValue({
      data: null,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  it("hides Standalone, shows only assigned subjects, resets subject on class change, and submits class_id + subject_id", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <AssignmentFormDialog
        open
        onClose={onClose}
        classes={instClasses}
        teachingAssignments={cstRows}
        isInstitutionalTeacher
        editingAssignment={null}
      />
    );

    const classSelect = screen.getByLabelText(/^class$/i);
    expect(
      screen.queryByRole("option", { name: /standalone/i })
    ).not.toBeInTheDocument();
    expect(classSelect).toHaveValue("10");

    const subjectSelect = screen.getByLabelText(/assigned subject/i);
    expect(screen.getByRole("option", { name: "Algorithms" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Operating Systems" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Networks" })).not.toBeInTheDocument();

    // Select subject for CS-401, then switch class to CS-402 -> subject must reset
    await user.selectOptions(subjectSelect, "501");
    expect(subjectSelect).toHaveValue("501");

    await user.selectOptions(classSelect, "11");
    expect(screen.getByLabelText(/assigned subject/i)).toHaveValue("");
    expect(screen.getByRole("option", { name: "Operating Systems" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Algorithms" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/assigned subject/i), "503");
    await user.type(screen.getByLabelText(/^title$/i), "OS Scheduling Project");

    const pdf = new File(["%PDF-1.4"], "os_lab.pdf", { type: "application/pdf" });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, pdf);

    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    await waitFor(() => {
      expect(mockCreateMutate).toHaveBeenCalledTimes(1);
    });
    const submitted = mockCreateMutate.mock.calls[0][0];
    expect(submitted.values.class_id).toBe("11");
    expect(submitted.values.subject_id).toBe("503");
    expect(submitted.values.subject).toBe("Operating Systems");
    expect(submitted.file).toBe(pdf);
    expect(submitted.omitPolicyFields).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("handles empty assigned subjects for a selected class with a clear message and prevents submit", async () => {
    const user = userEvent.setup();
    render(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={[instClasses[0]]}
        teachingAssignments={[]}
        isInstitutionalTeacher
        editingAssignment={null}
      />
    );

    expect(
      screen.getByText(/no subjects are assigned to you for this class/i)
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^title$/i), "Blocked HW");
    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    expect(mockCreateMutate).not.toHaveBeenCalled();
  });

  it("preserves legacy standalone and free-text subject creation for non-institutional teachers", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const legacyClass: ClassOption = {
      id: 20,
      name: "LEG-101",
      description: null,
      join_code: "LEG101",
      teacher_id: 7,
      teacher_name: "Prof. Ada",
      semester_id: null,
      academic_unit_id: null,
      student_count: 10,
      assignment_count: 0,
    };

    render(
      <AssignmentFormDialog
        open
        onClose={onClose}
        classes={[legacyClass]}
        teachingAssignments={[]}
        isInstitutionalTeacher={false}
        editingAssignment={null}
      />
    );

    const classSelect = screen.getByLabelText(/^class$/i);
    expect(screen.getByRole("option", { name: /standalone/i })).toBeInTheDocument();
    await user.selectOptions(classSelect, "");
    await user.type(screen.getByLabelText(/^title$/i), "Standalone Essay");
    await user.type(screen.getByLabelText(/^subject$/i), "Custom Humanities");
    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    await waitFor(() => {
      expect(mockCreateMutate).toHaveBeenCalledTimes(1);
    });
    expect(mockCreateMutate.mock.calls[0][0].values.class_id).toBe("");
    expect(mockCreateMutate.mock.calls[0][0].values.subject).toBe("Custom Humanities");
    expect(mockCreateMutate.mock.calls[0][0].values.subject_id).toBe("");
    expect(mockCreateMutate.mock.calls[0][0].omitPolicyFields).toBe(false);
    expect(screen.getByLabelText(/grace period/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/late penalty/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/resubmission policy/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/allow late submissions/i)).toBeInTheDocument();
  });

  it("preserves class-subject relationship during editing and surfaces 403 revoked errors clearly", async () => {
    const user = userEvent.setup();
    mockUpdateMutate.mockRejectedValueOnce(
      new ApiError("Access denied: You do not own this assignment.", 403)
    );

    const existingInstAssignment: AssignmentResponse = {
      id: 88,
      title: "Algo Lab 1",
      subject: "Algorithms",
      subject_id: 501,
      description: "Trees",
      due_date: "2026-12-20T12:00:00Z",
      status: "active",
      class_id: 10,
      class_name: "CS-401",
      semester_id: 5,
      assignment_type: "Lab",
      max_marks: 100,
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
      submission_count: 3,
      total_students: 30,
      has_attachment: false,
      download_url: null,
    };

    render(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={instClasses}
        teachingAssignments={cstRows}
        isInstitutionalTeacher
        editingAssignment={existingInstAssignment}
      />
    );

    expect(screen.getByLabelText(/^class$/i)).toHaveValue("10");
    expect(screen.getByLabelText(/assigned subject/i)).toHaveValue("501");
    expect(screen.getByLabelText(/^class$/i)).toBeDisabled();
    expect(screen.getByLabelText(/assigned subject/i)).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(mockUpdateMutate).toHaveBeenCalledTimes(1);
    });
    expect(mockUpdateMutate.mock.calls[0][0].id).toBe(88);
    expect(mockUpdateMutate.mock.calls[0][0].input.values.class_id).toBe("10");
    expect(mockUpdateMutate.mock.calls[0][0].input.values.subject_id).toBe("501");
    expect(mockUpdateMutate.mock.calls[0][0].input.omitPolicyFields).toBe(true);
    expect(await screen.findByText(/do not own this assignment/i)).toBeInTheDocument();
  });

  it("displays read-only Admin ClassPolicy summary on institutional create/edit and reflects Admin updates without editable policy inputs", async () => {
    const user = userEvent.setup();
    mockUseClassPolicy.mockReturnValue({
      data: {
        id: 5,
        class_id: 10,
        require_physical_sign: true,
        block_grading_until_verified: true,
        allow_late: false,
        grace_period_minutes: 20,
        late_penalty_percent: 15,
        resubmission_policy: "approval_only",
        show_public_leaderboard: false,
        leaderboard_top_n: 10,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const { rerender } = render(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={instClasses}
        teachingAssignments={cstRows}
        isInstitutionalTeacher
        editingAssignment={null}
      />
    );

    expect(screen.getByText("Effective Class Policy")).toBeInTheDocument();
    expect(screen.getByText("Configured by Admin")).toBeInTheDocument();
    expect(screen.getByText("Read-Only")).toBeInTheDocument();
    expect(screen.getByText("Disallowed")).toBeInTheDocument();
    expect(screen.getByText("20 mins")).toBeInTheDocument();
    expect(screen.getByText("15%")).toBeInTheDocument();
    expect(screen.getByText("Teacher Approval Only")).toBeInTheDocument();
    expect(screen.getByText("Required")).toBeInTheDocument();
    expect(screen.getByText("Blocked Until Verified")).toBeInTheDocument();
    expect(screen.queryByLabelText(/grace period/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/late penalty/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/resubmission policy/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/allow late submissions/i)).not.toBeInTheDocument();

    // Admin updates ClassPolicy -> re-render reflects updated effective policy and unconfigured System Defaults
    mockUseClassPolicy.mockReturnValue({
      data: {
        id: 5,
        class_id: 10,
        require_physical_sign: false,
        block_grading_until_verified: false,
        allow_late: true,
        grace_period_minutes: 30,
        late_penalty_percent: 5,
        resubmission_policy: "until_due",
        show_public_leaderboard: false,
        leaderboard_top_n: 10,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-02T00:00:00Z",
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    rerender(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={instClasses}
        teachingAssignments={cstRows}
        isInstitutionalTeacher
        editingAssignment={null}
      />
    );
    expect(screen.getByText("Allowed")).toBeInTheDocument();
    expect(screen.getByText("30 mins")).toBeInTheDocument();
    expect(screen.getByText("5%")).toBeInTheDocument();
    expect(screen.getByText("Until Due Date")).toBeInTheDocument();

    // Switching to an unconfigured class (no ClassPolicy row) shows System Defaults
    mockUseClassPolicy.mockReturnValue({
      data: null,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    await user.selectOptions(screen.getByLabelText(/^class$/i), "11");
    expect(screen.getByText("System Defaults")).toBeInTheDocument();
    expect(screen.getByText("Read-Only")).toBeInTheDocument();
  });

  it("keeps editable policy controls and omitPolicyFields=false for legacy class assignments", async () => {
    const user = userEvent.setup();
    const legacyClass: ClassOption = {
      id: 20,
      name: "LEG-101",
      description: null,
      join_code: "LEG101",
      teacher_id: 7,
      teacher_name: "Prof. Ada",
      semester_id: null,
      academic_unit_id: null,
      student_count: 10,
      assignment_count: 0,
    };
    render(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={[legacyClass]}
        teachingAssignments={[]}
        isInstitutionalTeacher={false}
        editingAssignment={null}
      />
    );

    expect(screen.queryByText("Effective Class Policy")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^title$/i), "Legacy Class Task");
    await user.type(screen.getByLabelText(/^subject$/i), "Algebra");
    await user.selectOptions(screen.getByLabelText(/resubmission policy/i), "until_due");
    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    await waitFor(() => {
      expect(mockCreateMutate).toHaveBeenCalledTimes(1);
    });
    expect(mockCreateMutate.mock.calls[0][0].omitPolicyFields).toBe(false);
    expect(mockCreateMutate.mock.calls[0][0].values.resubmission_policy).toBe("until_due");
  });

  it("clears previous subject_id when editing legacy free-text Subject and preserves it when Subject is unchanged", async () => {
    const user = userEvent.setup();
    const legacyClass: ClassOption = {
      id: 20,
      name: "LEG-101",
      description: null,
      join_code: "LEG101",
      teacher_id: 7,
      teacher_name: "Prof. Ada",
      semester_id: null,
      academic_unit_id: null,
      student_count: 10,
      assignment_count: 1,
    };
    const legacyClassAssignment: AssignmentResponse = {
      id: 91,
      title: "Mechanics HW",
      subject: "Old Physics",
      subject_id: 55,
      description: "Kinematics",
      due_date: "2026-12-20T12:00:00Z",
      status: "active",
      class_id: 20,
      class_name: "LEG-101",
      semester_id: null,
      assignment_type: "Assignment",
      max_marks: 100,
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
      submission_count: 0,
      total_students: 10,
      has_attachment: false,
      download_url: null,
    };

    // Case 1: Leave Subject unchanged (only edit Title) -> subject_id "55" preserved
    const { rerender } = render(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={[legacyClass]}
        teachingAssignments={[]}
        isInstitutionalTeacher={false}
        editingAssignment={legacyClassAssignment}
      />
    );

    const titleInput = screen.getByLabelText(/^title$/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Mechanics HW Revised");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(mockUpdateMutate).toHaveBeenCalledTimes(1);
    });
    expect(mockUpdateMutate.mock.calls[0][0].input.values.subject).toBe("Old Physics");
    expect(mockUpdateMutate.mock.calls[0][0].input.values.subject_id).toBe("55");

    // Case 2: Change free-text Subject -> previous subject_id cleared
    mockUpdateMutate.mockClear();
    rerender(
      <AssignmentFormDialog
        open
        onClose={vi.fn()}
        classes={[legacyClass]}
        teachingAssignments={[]}
        isInstitutionalTeacher={false}
        editingAssignment={{ ...legacyClassAssignment, id: 92 }}
      />
    );

    const subjectInput = screen.getByLabelText(/^subject$/i);
    await user.clear(subjectInput);
    await user.type(subjectInput, "Applied Physics");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(mockUpdateMutate).toHaveBeenCalledTimes(1);
    });
    expect(mockUpdateMutate.mock.calls[0][0].input.values.subject).toBe("Applied Physics");
    expect(mockUpdateMutate.mock.calls[0][0].input.values.subject_id).toBe("");
  });
});
