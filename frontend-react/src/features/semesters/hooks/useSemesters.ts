import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  archiveSemester,
  createSemester,
  deleteSemester,
  finalizeSemester,
  getSemesterDashboard,
  listSemestersFull,
  updateSemester,
} from "../services/semestersApi";
import type { SemesterCreatePayload, SemesterUpdatePayload } from "../types/semester";

export function useSemesters(statusFilter: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["semesters", statusFilter ?? "all"],
    queryFn: () => listSemestersFull(statusFilter),
    enabled,
  });
}

export function useSemesterDashboard(semesterId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["semester-dashboard", semesterId],
    queryFn: () => getSemesterDashboard(semesterId!),
    enabled: enabled && semesterId !== null,
  });
}

export function useCreateSemester() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: SemesterCreatePayload) => createSemester(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateSemester() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: SemesterUpdatePayload }) =>
      updateSemester(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["semester-report"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteSemester() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteSemester(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useArchiveSemester() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => archiveSemester(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["semester-report"] });
    },
  });
}

export function useFinalizeSemester() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => finalizeSemester(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["semesters"] });
      void qc.invalidateQueries({ queryKey: ["semester-report"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

