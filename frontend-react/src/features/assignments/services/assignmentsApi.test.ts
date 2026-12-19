import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { assignmentFormSchema, validateQuestionPdfFile, validateSubmissionFile } from "../schemas/assignmentSchemas";
import { createAssignment, formatAssignmentApiError, updateAssignment } from "./assignmentsApi";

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

  it("includes subject_id in both JSON and FormData institutional create/update payloads without setting manual Content-Type", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ id: 22 }), { status: 201 })
    );

    const institutionalValues = { ...baseValues, subject_id: "501" };

    // 1. JSON create includes subject_id
    await createAssignment({ values: institutionalValues, file: null });
    const jsonCreateCall = fetchSpy.mock.calls[0];
    const jsonCreateBody = JSON.parse(String(jsonCreateCall[1]?.body));
    expect(jsonCreateBody.class_id).toBe(5);
    expect(jsonCreateBody.subject_id).toBe(501);
    expect(jsonCreateBody.subject).toBe("Compilers");

    // 2. FormData create includes subject_id and preserves boundary generation
    const pdf = new File(["%PDF-1.4"], "inst.pdf", { type: "application/pdf" });
    await createAssignment({ values: institutionalValues, file: pdf });
    const fdCreateCall = fetchSpy.mock.calls[1];
    const fdCreate = fdCreateCall[1]?.body as FormData;
    expect(fdCreate).toBeInstanceOf(FormData);
    expect(fdCreate.get("class_id")).toBe("5");
    expect(fdCreate.get("subject_id")).toBe("501");

    // 3. JSON update includes subject_id when present and omits it when empty (legacy)
    await updateAssignment(22, { values: institutionalValues, file: null });
    const jsonUpdateBody = JSON.parse(String(fetchSpy.mock.calls[2][1]?.body));
    expect(jsonUpdateBody.subject_id).toBe(501);

    await updateAssignment(22, { values: baseValues, file: null });
    const legacyUpdateBody = JSON.parse(String(fetchSpy.mock.calls[3][1]?.body));
    expect("subject_id" in legacyUpdateBody).toBe(false);

    // 4. FormData update includes subject_id
    await updateAssignment(22, { values: institutionalValues, file: pdf });
    const fdUpdate = fetchSpy.mock.calls[4][1]?.body as FormData;
    expect(fdUpdate.get("subject_id")).toBe("501");
  });

  it("formats 401, 403, 404, 422, and 500 API errors clearly", () => {
    expect(formatAssignmentApiError(new ApiError("", 401), "fallback")).toContain("session has expired");
    expect(formatAssignmentApiError(new ApiError("", 403), "fallback")).toContain("not authorized");
    expect(formatAssignmentApiError(new ApiError("", 404), "fallback")).toContain("not found");
    expect(formatAssignmentApiError(new ApiError("Standalone disabled", 422), "fallback")).toBe(
      "Standalone disabled"
    );
    expect(formatAssignmentApiError(new ApiError("", 500), "fallback")).toContain("Server error");
  });

  it("omits V1 policy fields from JSON and FormData payloads when omitPolicyFields is true", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ id: 30 }), { status: 201 })
    );
    try {
      const institutionalValues = { ...baseValues, subject_id: "501" };
      const pdf = new File(["%PDF-1.4"], "inst.pdf", { type: "application/pdf" });

      await createAssignment({ values: institutionalValues, file: null, omitPolicyFields: true });
      const jsonCreate = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
      expect("allow_late" in jsonCreate).toBe(false);
      expect("grace_period_minutes" in jsonCreate).toBe(false);
      expect("late_penalty_percent" in jsonCreate).toBe(false);
      expect("resubmission_policy" in jsonCreate).toBe(false);

      await createAssignment({ values: institutionalValues, file: pdf, omitPolicyFields: true });
      const fdCreate = fetchSpy.mock.calls[1][1]?.body as FormData;
      expect(fdCreate.has("allow_late")).toBe(false);
      expect(fdCreate.has("grace_period_minutes")).toBe(false);
      expect(fdCreate.has("late_penalty_percent")).toBe(false);
      expect(fdCreate.has("resubmission_policy")).toBe(false);

      await updateAssignment(30, { values: institutionalValues, file: null, omitPolicyFields: true });
      const jsonUpdate = JSON.parse(String(fetchSpy.mock.calls[2][1]?.body));
      expect("allow_late" in jsonUpdate).toBe(false);
      expect("resubmission_policy" in jsonUpdate).toBe(false);

      await updateAssignment(30, { values: institutionalValues, file: pdf, omitPolicyFields: true });
      const fdUpdate = fetchSpy.mock.calls[3][1]?.body as FormData;
      expect(fdUpdate.has("allow_late")).toBe(false);
      expect(fdUpdate.has("resubmission_policy")).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

