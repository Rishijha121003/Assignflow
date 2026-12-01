import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as apiClient from "@/lib/api/client";
import { TeacherAssignmentsPage } from "./TeacherAssignmentsPage";

vi.mock("../hooks/useAssignments", () => ({
  useAssignmentsList: () => ({
    isLoading: false,
    isError: false,
    data: [
      {
        id: 1,
        title: "Compiler Lab 1",
        subject: "Compilers",
        unit: 2,
        class_id: 10,
        class_name: "CS-A",
        due_date: "2026-12-01T12:00:00Z",
        max_marks: 100,
        submission_count: 5,
        total_students: 20,
        status: "active",
        download_url: "/api/assignments/1/download",
        file_name: "compiler_lab_1.pdf",
      },
      {
        id: 2,
        title: "Theory Quiz",
        subject: "Automata",
        unit: 1,
        class_id: 10,
        class_name: "CS-A",
        due_date: "2026-12-05T12:00:00Z",
        max_marks: 20,
        submission_count: 0,
        total_students: 20,
        status: "draft",
        download_url: null,
        file_name: null,
      },
    ],
  }),
  useAssignmentClasses: () => ({
    data: [{ id: 10, name: "CS-A" }],
  }),
  usePublishAssignment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useDeleteAssignment: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("../components/AssignmentFormDialog", () => ({
  AssignmentFormDialog: () => null,
}));

vi.mock("../components/AssignmentSubmissionsDialog", () => ({
  AssignmentSubmissionsDialog: () => null,
}));

describe("TeacherAssignmentsPage mobile PDF download", () => {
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
});

