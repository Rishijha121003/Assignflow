import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { institutionKeys } from "@/features/institution/hooks/useInstitution";
import { ApiError } from "@/lib/api/client";
import {
  useCreateAssignment,
  useDeleteAssignment,
  usePublishAssignment,
  useUpdateAssignment,
} from "./useAssignments";

function createWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

const sampleInput = {
  values: {
    title: "HW 1",
    subject: "Algorithms",
    subject_id: "501",
    description: "Trees",
    due_date: "2026-12-20T12:00",
    status: "active" as const,
    class_id: "10",
    assignment_type: "Assignment" as const,
    max_marks: 100,
    unit: 1,
    allow_late: true,
    grace_period_minutes: 0,
    late_penalty_percent: 0,
    resubmission_policy: "approval_only" as const,
  },
  file: null,
};

describe("useAssignments cache invalidation on success and 403/404", () => {
  it("invalidates assignment-classes alongside assignments, teachingAssignments, and dashboard on 403/404 for publish and delete", async () => {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Access denied" }), { status: 403 })
    );

    const publishHook = renderHook(() => usePublishAssignment(), { wrapper: createWrapper(qc) });
    await act(async () => {
      await expect(publishHook.result.current.mutateAsync(1)).rejects.toBeInstanceOf(ApiError);
    });

    const publishInvalidatedKeys = invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey);
    expect(publishInvalidatedKeys).toEqual(
      expect.arrayContaining([
        ["assignments"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
      ])
    );

    invalidateSpy.mockClear();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Not found" }), { status: 404 })
    );

    const deleteHook = renderHook(() => useDeleteAssignment(), { wrapper: createWrapper(qc) });
    await act(async () => {
      await expect(deleteHook.result.current.mutateAsync(1)).rejects.toBeInstanceOf(ApiError);
    });

    const deleteInvalidatedKeys = invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey);
    expect(deleteInvalidatedKeys).toEqual(
      expect.arrayContaining([
        ["assignments"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
      ])
    );
  });

  it("invalidates uniformly on create/update 403 and preserves onSuccess invalidation without firing revocation invalidation on 422", async () => {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Validation failed" }), { status: 422 })
    );
    const createHook = renderHook(() => useCreateAssignment(), { wrapper: createWrapper(qc) });
    await act(async () => {
      await expect(createHook.result.current.mutateAsync(sampleInput)).rejects.toBeInstanceOf(
        ApiError
      );
    });
    expect(invalidateSpy).not.toHaveBeenCalled();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Forbidden" }), { status: 403 })
    );
    const updateHook = renderHook(() => useUpdateAssignment(), { wrapper: createWrapper(qc) });
    await act(async () => {
      await expect(
        updateHook.result.current.mutateAsync({ id: 5, input: sampleInput })
      ).rejects.toBeInstanceOf(ApiError);
    });
    expect(invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey)).toEqual(
      expect.arrayContaining([
        ["assignments"],
        ["assignment-classes"],
        institutionKeys.teachingAssignments,
        ["dashboard"],
      ])
    );

    invalidateSpy.mockClear();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 5 }), { status: 200 })
    );
    const publishSuccessHook = renderHook(() => usePublishAssignment(), {
      wrapper: createWrapper(qc),
    });
    await act(async () => {
      await publishSuccessHook.result.current.mutateAsync(5);
    });
    expect(invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey)).toEqual([
      ["assignments"],
      ["dashboard"],
    ]);
  });
});
