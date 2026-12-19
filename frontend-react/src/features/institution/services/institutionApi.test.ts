import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import {
  institutionKeys,
  useAssignOrReassignSubjectTeacher,
  useCreateAcademicUnit,
  useCreateUnitTeacher,
  useEnrollStudentForAdmin,
  useRemoveStudentForAdmin,
  useUnassignSubjectTeacher,
} from "../hooks/useInstitution";
import {
  assignOrReassignSubjectTeacher,
  createAcademicUnit,
  createClassSubjectForAdmin,
  createUnitClass,
  createUnitSemester,
  createUnitTeacher,
  deleteClassSubjectForAdmin,
  enrollStudentInClassForAdmin,
  getInstitutionOverview,
  listAdminUnits,
  listClassStudentsForAdmin,
  listClassSubjectsForAdmin,
  listClassTeacherAssignments,
  listTeachingAssignments,
  listUnitClasses,
  listUnitSemesters,
  listUnitTeachers,
  removeStudentFromClassForAdmin,
  unassignSubjectTeacher,
  updateAcademicUnit,
  updateClassSubjectForAdmin,
  updateUnitClass,
  updateUnitTeacherStatus,
} from "./institutionApi";

function mockJson(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status });
}

describe("institutionApi & useInstitution cache invalidation", () => {
  it("calls expected institutional endpoints with exact methods, query params, and payloads", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_input, init) => {
        if (init?.method === "DELETE") {
          return new Response(null, { status: 204 });
        }
        return mockJson({}, 200);
      });

    await getInstitutionOverview();
    await listAdminUnits();
    await createAcademicUnit({
      name: "Computer Science",
      code: "CSE",
      unit_type: "department",
      parent_unit_id: 1,
    });
    await updateAcademicUnit(2, { name: "CSE Dept", code: "CSE2" });
    await listUnitTeachers(2, true);
    await createUnitTeacher(2, {
      email: "t@edu.test",
      full_name: "Dr. Jane",
      password: "Password123",
    });
    await updateUnitTeacherStatus(2, 7, { is_active: false });
    await listUnitSemesters(2);
    await createUnitSemester(2, {
      name: "Fall 2026",
      academic_year: "2026 - 2027",
      start_date: "2026-08-01",
      end_date: "2026-12-15",
      status: "active",
      program: "B.Tech CSE",
    });
    await listUnitClasses(2);
    await createUnitClass(2, { name: "CSE 3A", description: "Section A", semester_id: 5 });
    await updateUnitClass(10, { regenerate_join_code: true });
    await listClassSubjectsForAdmin(10);
    await createClassSubjectForAdmin(10, { name: "Algorithms" });
    await updateClassSubjectForAdmin(10, 20, { name: "Advanced Algorithms" });
    await deleteClassSubjectForAdmin(10, 20);
    await listClassTeacherAssignments(10);
    await assignOrReassignSubjectTeacher(10, 20, { teacher_id: 7 });
    await unassignSubjectTeacher(10, 20);
    await listClassStudentsForAdmin(10);
    await enrollStudentInClassForAdmin(10, { email: "student@edu.test" });
    await removeStudentFromClassForAdmin(10, 99);
    await listTeachingAssignments();

    const calls = fetchSpy.mock.calls.map(([url, init]) => ({
      url: String(url),
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }));

    expect(calls).toEqual([
      { url: "/api/institution", method: "GET", body: undefined },
      { url: "/api/institution/units", method: "GET", body: undefined },
      {
        url: "/api/institution/units",
        method: "POST",
        body: { name: "Computer Science", code: "CSE", unit_type: "department", parent_unit_id: 1 },
      },
      {
        url: "/api/institution/units/2",
        method: "PATCH",
        body: { name: "CSE Dept", code: "CSE2" },
      },
      { url: "/api/institution/units/2/teachers?active_only=true", method: "GET", body: undefined },
      {
        url: "/api/institution/units/2/teachers",
        method: "POST",
        body: { email: "t@edu.test", full_name: "Dr. Jane", password: "Password123" },
      },
      {
        url: "/api/institution/units/2/teachers/7/status",
        method: "PATCH",
        body: { is_active: false },
      },
      { url: "/api/institution/units/2/semesters", method: "GET", body: undefined },
      {
        url: "/api/institution/units/2/semesters",
        method: "POST",
        body: {
          name: "Fall 2026",
          academic_year: "2026 - 2027",
          start_date: "2026-08-01",
          end_date: "2026-12-15",
          status: "active",
          program: "B.Tech CSE",
        },
      },
      { url: "/api/institution/units/2/classes", method: "GET", body: undefined },
      {
        url: "/api/institution/units/2/classes",
        method: "POST",
        body: { name: "CSE 3A", description: "Section A", semester_id: 5 },
      },
      {
        url: "/api/institution/classes/10",
        method: "PATCH",
        body: { regenerate_join_code: true },
      },
      { url: "/api/institution/classes/10/subjects", method: "GET", body: undefined },
      {
        url: "/api/institution/classes/10/subjects",
        method: "POST",
        body: { name: "Algorithms" },
      },
      {
        url: "/api/institution/classes/10/subjects/20",
        method: "PATCH",
        body: { name: "Advanced Algorithms" },
      },
      { url: "/api/institution/classes/10/subjects/20", method: "DELETE", body: undefined },
      { url: "/api/institution/classes/10/teacher-assignments", method: "GET", body: undefined },
      {
        url: "/api/institution/classes/10/subjects/20/teacher",
        method: "PUT",
        body: { teacher_id: 7 },
      },
      {
        url: "/api/institution/classes/10/subjects/20/teacher",
        method: "DELETE",
        body: undefined,
      },
      { url: "/api/institution/classes/10/students", method: "GET", body: undefined },
      {
        url: "/api/institution/classes/10/students",
        method: "POST",
        body: { email: "student@edu.test" },
      },
      { url: "/api/institution/classes/10/students/99", method: "DELETE", body: undefined },
      { url: "/api/institution/teaching-assignments", method: "GET", body: undefined },
    ]);
  });

  it("propagates backend ApiError detail on scope and conflict failures", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      mockJson(
        { detail: "Access denied: You do not have administrative scope for this academic unit." },
        403
      )
    );

    await expect(
      createUnitClass(99, { name: "Restricted Class" })
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
      message: "Access denied: You do not have administrative scope for this academic unit.",
    } satisfies Partial<ApiError>);
  });

  it("invalidates only affected React Query keys after institutional mutations", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return mockJson({ id: 1 }, 200);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const unitHook = renderHook(() => useCreateAcademicUnit(), { wrapper });
    await act(async () => {
      await unitHook.result.current.mutateAsync({
        name: "AI & ML",
        unit_type: "department",
        parent_unit_id: 1,
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.overview });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.units });

    invalidateSpy.mockClear();
    const teacherHook = renderHook(() => useCreateUnitTeacher(2), { wrapper });
    await act(async () => {
      await teacherHook.result.current.mutateAsync({
        email: "newt@edu.test",
        full_name: "Prof. Lee",
        password: "Password123",
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.teachersRoot });

    invalidateSpy.mockClear();
    const assignHook = renderHook(() => useAssignOrReassignSubjectTeacher(10), { wrapper });
    await act(async () => {
      await assignHook.result.current.mutateAsync({
        subjectId: 20,
        payload: { teacher_id: 7 },
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: institutionKeys.classAssignments(10),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: institutionKeys.classSubjects(10),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.teachersRoot });

    invalidateSpy.mockClear();
    const unassignHook = renderHook(() => useUnassignSubjectTeacher(10), { wrapper });
    await act(async () => {
      await unassignHook.result.current.mutateAsync(20);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: institutionKeys.classAssignments(10),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.teachersRoot });

    invalidateSpy.mockClear();
    const enrollHook = renderHook(() => useEnrollStudentForAdmin(10, 2), { wrapper });
    await act(async () => {
      await enrollHook.result.current.mutateAsync({ email: "s@edu.test" });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.classStudents(10) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.classes(2) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.semesters(2) });

    invalidateSpy.mockClear();
    const removeHook = renderHook(() => useRemoveStudentForAdmin(10, 2), { wrapper });
    await act(async () => {
      await removeHook.result.current.mutateAsync(55);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.classStudents(10) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.classes(2) });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: institutionKeys.semesters(2) });
  });
});
