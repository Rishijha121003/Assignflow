import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CalendarPage } from "./CalendarPage";

const now = new Date();
const year = now.getFullYear();
const month = now.getMonth();
const pad = (n: number) => String(n).padStart(2, "0");
const day10Iso = `${year}-${pad(month + 1)}-10T12:00:00`;
const day15Iso = `${year}-${pad(month + 1)}-15T15:00:00`;
const day10Key = `${year}-${pad(month + 1)}-10`;

const mockAssignments = [
  {
    id: 1,
    title: "Compiler Lab 1",
    subject: "Compilers",
    class_id: 10,
    class_name: "CS-A",
    due_date: day10Iso,
    status: "active",
    max_marks: 100,
    submission_count: 4,
    total_students: 20,
  },
  {
    id: 2,
    title: "OS Quiz 2",
    subject: "OS",
    class_id: 20,
    class_name: "CS-B",
    due_date: day15Iso,
    status: "active",
    max_marks: 25,
    submission_count: 10,
    total_students: 20,
  },
];

const mockClasses = [
  { id: 10, name: "CS-A" },
  { id: 20, name: "CS-B" },
];

vi.mock("@/features/auth/useAuth", () => ({
  useAuth: () => ({ user: { id: 1, role: "teacher" } }),
}));

vi.mock("@/features/assignments/hooks/useAssignments", () => ({
  useAssignmentsList: () => ({
    isLoading: false,
    isError: false,
    data: mockAssignments,
  }),
  useAssignmentClasses: () => ({
    data: mockClasses,
  }),
  useMySubmissionsList: () => ({
    data: [],
  }),
}));

describe("CalendarPage", () => {
  it("supports Month/Agenda switching, month navigation, date selection, and class filtering", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CalendarPage />
      </MemoryRouter>
    );

    // Date selection updates the deadlines panel
    const day10Button = screen.getByRole("button", { name: new RegExp(`^${day10Key}`) });
    await user.click(day10Button);
    expect(screen.getByText(`Deadlines on ${day10Key}`)).toBeInTheDocument();
    expect(screen.getAllByText("Compiler Lab 1").length).toBeGreaterThanOrEqual(1);

    // Month navigation changes displayed month header
    const initialMonthTitle = screen.getAllByRole("heading", { level: 2 })[0].textContent;
    await user.click(screen.getByRole("button", { name: /next month/i }));
    expect(screen.getAllByRole("heading", { level: 2 })[0].textContent).not.toBe(
      initialMonthTitle
    );
    await user.click(screen.getByRole("button", { name: /^today$/i }));
    expect(screen.getAllByRole("heading", { level: 2 })[0].textContent).toBe(initialMonthTitle);

    // Switch to Agenda view and filter by class
    await user.click(screen.getByRole("button", { name: /agenda/i }));
    expect(screen.getByText(/upcoming & past deadlines \(2\)/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/filter calendar by class/i), "10");
    expect(screen.getByText(/upcoming & past deadlines \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText("Compiler Lab 1")).toBeInTheDocument();
    expect(screen.queryByText("OS Quiz 2")).not.toBeInTheDocument();
  });
});

