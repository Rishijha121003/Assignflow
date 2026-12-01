import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as apiClient from "@/lib/api/client";
import { TeacherSubmissionsPage } from "./TeacherSubmissionsPage";

vi.mock("../hooks/useSubmissions", () => ({
  useGlobalSubmissions: () => ({
    isLoading: false,
    isError: false,
    data: [
      {
        id: 21,
        assignment_id: 1,
        assignment_title: "OS Lab 2",
        class_name: "CS-B",
        student_name: "Priya Nair",
        student_email: "priya@college.edu",
        attempt_number: 1,
        submitted_at: "2026-11-15T10:00:00Z",
        status: "submitted",
        grade: null,
        max_marks: 50,
        is_late: false,
        reevaluation_id: 9,
        file_name: "os_lab_2.pdf",
        preview_url: "/api/submissions/21/preview",
        download_url: "/api/submissions/21/download",
      },
      {
        id: 22,
        assignment_id: 1,
        assignment_title: "OS Lab 2",
        class_name: "CS-B",
        student_name: "Rohan Das",
        student_email: "rohan@college.edu",
        attempt_number: 1,
        submitted_at: "2026-11-15T11:00:00Z",
        status: "submitted",
        grade: null,
        max_marks: 50,
        is_late: false,
        reevaluation_id: null,
        file_name: "code.zip",
        preview_url: "/api/submissions/22/preview",
        download_url: "/api/submissions/22/download",
      },
    ],
  }),
}));

vi.mock("../components/SubmissionInspectDialog", () => ({
  SubmissionInspectDialog: () => null,
}));

describe("TeacherSubmissionsPage mobile Preview action", () => {
  it("shows Preview button on mobile cards only for previewable files and opens FilePreviewDialog", async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(apiClient, "fetchAuthenticatedPreview").mockResolvedValueOnce({
      objectUrl: "blob:submission-preview",
      contentType: "application/pdf",
    });

    render(<TeacherSubmissionsPage />);

    const previewButtons = screen.getAllByRole("button", { name: /^preview$/i });
    expect(previewButtons).toHaveLength(1);
    expect(screen.getAllByText("Re-eval").length).toBeGreaterThanOrEqual(1);

    await user.click(previewButtons[0]);
    expect(await screen.findByTitle("os_lab_2.pdf")).toHaveAttribute(
      "src",
      "blob:submission-preview"
    );
  });
});

