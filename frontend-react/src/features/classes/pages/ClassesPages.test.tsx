import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { StudentClassesPage } from "./StudentClassesPage";
import { TeacherClassesPage } from "./TeacherClassesPage";

const mockClasses = [
  {
    id: 1,
    name: "CSE 3A — Compilers",
    description: "Lexing and Parsing",
    semester_id: 5,
    semester_name: "Sem 5",
    join_code: "COMP3A",
    student_count: 32,
    assignment_count: 4,
    teacher_name: "Dr. Jane Foster",
  },
  {
    id: 2,
    name: "CSE 3B — Operating Systems",
    description: "Scheduling and Memory",
    semester_id: 6,
    semester_name: "Sem 6",
    join_code: "OS3B99",
    student_count: 28,
    assignment_count: 3,
    teacher_name: "Prof. Rao",
  },
];

const mockSemesters = [
  { id: 5, name: "Sem 5" },
  { id: 6, name: "Sem 6" },
];

vi.mock("../hooks/useClasses", () => ({
  useClassesList: () => ({
    isLoading: false,
    isError: false,
    data: mockClasses,
  }),
  useSemestersList: () => ({
    data: mockSemesters,
  }),
  useDeleteClass: () => ({ isPending: false, mutateAsync: vi.fn() }),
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
});

