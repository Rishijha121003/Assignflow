import { describe, expect, it, vi } from "vitest";
import { assignmentFormSchema, validateQuestionPdfFile, validateSubmissionFile } from "../schemas/assignmentSchemas";
import { createAssignment, updateAssignment } from "./assignmentsApi";

const baseValues = {
  title: "Compiler Lab 1",
  subject: "Compilers",
  description: "Implement lexer",
  due_date: "2026-12-20T12:00",
  status: "active" as const,
  class_id: "5",
  assignment_type: "Lab" as const,
  max_marks: 75.5,
  unit: 2,
  allow_late: false,
  grace_period_minutes: 0,
  late_penalty_percent: 12.5,
  resubmission_policy: "until_due" as const,
};

describe("assignmentSchemas & assignmentsApi multipart serialization", () => {
  it("validates assignment schema and file validators", () => {
    const parsed = assignmentFormSchema.safeParse(baseValues);
    expect(parsed.success).toBe(true);

    const badPdf = new File(["hello"], "notes.txt", { type: "text/plain" });
    expect(validateQuestionPdfFile(badPdf)).toContain("PDF");

    const emptyPdf = new File([], "empty.pdf", { type: "application/pdf" });
    expect(validateQuestionPdfFile(emptyPdf)).toContain("empty");

    const validDocx = new File(["docx"], "work.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(validateSubmissionFile(validDocx)).toBeNull();
  });

  it("serializes all assessment/policy fields, zeros, false booleans, and decimals in multipart create", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: 10 }), { status: 201 })
    );
    const pdf = new File(["%PDF-1.4"], "lab1.pdf", { type: "application/pdf" });

    await createAssignment({ values: baseValues, file: pdf });

    const [, init] = fetchSpy.mock.calls[0];
    const fd = init?.body as FormData;
    expect(fd).toBeInstanceOf(FormData);
    expect(fd.get("assignment_type")).toBe("Lab");
    expect(fd.get("max_marks")).toBe("75.5");
    expect(fd.get("unit")).toBe("2");
    expect(fd.get("allow_late")).toBe("false");
    expect(fd.get("grace_period_minutes")).toBe("0");
    expect(fd.get("late_penalty_percent")).toBe("12.5");
    expect(fd.get("resubmission_policy")).toBe("until_due");
    expect(fd.get("class_id")).toBe("5");
  });

  it("serializes replacement PDF update including class_id clearing and zero values", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: 10 }), { status: 200 })
    );
    const pdf = new File(["%PDF-1.4"], "lab1_v2.pdf", { type: "application/pdf" });

    await updateAssignment(10, {
      values: { ...baseValues, class_id: "", late_penalty_percent: 0, allow_late: true },
      file: pdf,
    });

    const [, init] = fetchSpy.mock.calls[0];
    const fd = init?.body as FormData;
    expect(fd.get("class_id")).toBe("null");
    expect(fd.get("allow_late")).toBe("true");
    expect(fd.get("late_penalty_percent")).toBe("0");
    expect(fd.get("max_marks")).toBe("75.5");
  });
});

