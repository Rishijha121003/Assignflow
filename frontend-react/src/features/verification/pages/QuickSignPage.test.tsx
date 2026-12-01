import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { QuickSignPage } from "./QuickSignPage";

const mockBulkVerifyMutateAsync = vi.fn();

const mockClasses = [{ id: 1, name: "CS-101" }];
const mockAssignments = [{ id: 10, class_id: 1, title: "Lab 1" }];
const mockQuickSignRows = [
  {
    submission_id: 101,
    student_name: "Alice Pending",
    student_email: "alice@college.edu",
    assignment_title: "Lab 1",
    attempt_number: 1,
    submitted_at: "2026-11-01T10:00:00Z",
    is_late: false,
    verification_status: "PENDING",
    last_verifier_name: null,
    grading_status: "UNGRADED",
    effective_score: null,
  },
  {
    submission_id: 102,
    student_name: "Bob Verified",
    student_email: "bob@college.edu",
    assignment_title: "Lab 1",
    attempt_number: 1,
    submitted_at: "2026-11-01T11:00:00Z",
    is_late: true,
    verification_status: "VERIFIED",
    last_verifier_name: "Prof. Smith",
    grading_status: "RELEASED",
    effective_score: 95,
  },
];

vi.mock("@/features/classes/hooks/useClasses", () => ({
  useClassesList: () => ({
    isLoading: false,
    data: mockClasses,
  }),
}));

vi.mock("@/features/assignments/hooks/useAssignments", () => ({
  useAssignmentsList: () => ({
    isLoading: false,
    data: mockAssignments,
  }),
}));

vi.mock("../hooks/useVerification", () => ({
  useQuickSignGrid: () => ({
    isLoading: false,
    isError: false,
    data: mockQuickSignRows,
  }),
  useVerifySubmission: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useBulkVerifySubmissions: () => ({
    isPending: false,
    mutateAsync: mockBulkVerifyMutateAsync,
  }),
}));

vi.mock("../components/RevokeVerificationDialog", () => ({
  RevokeVerificationDialog: () => null,
}));

vi.mock("../components/VerificationHistoryDialog", () => ({
  VerificationHistoryDialog: () => null,
}));

describe("QuickSignPage mobile selection", () => {
  it("supports mobile row selection, disables verified rows, and syncs Select All and Sign Selected count", async () => {
    const user = userEvent.setup();
    render(<QuickSignPage />);

    const aliceMobileCheckbox = await screen.findByRole("checkbox", {
      name: "Select Alice Pending (mobile)",
    });
    const bobMobileCheckbox = screen.getByRole("checkbox", {
      name: "Select Bob Verified (mobile)",
    });
    const selectAllMobile = screen.getByRole("checkbox", {
      name: "Select all verifiable submissions (mobile)",
    });

    expect(bobMobileCheckbox).toBeDisabled();
    expect(screen.getByRole("button", { name: /sign selected \(0\)/i })).toBeDisabled();

    await user.click(aliceMobileCheckbox);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /sign selected \(1\)/i })).toBeEnabled();
    });
    expect(selectAllMobile).toBeChecked();

    await user.click(selectAllMobile);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /sign selected \(0\)/i })).toBeDisabled();
    });
    expect(aliceMobileCheckbox).not.toBeChecked();

    await user.click(selectAllMobile);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /sign selected \(1\)/i })).toBeEnabled();
    });
    expect(aliceMobileCheckbox).toBeChecked();
  });
});

