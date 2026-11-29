import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSemesters } from "@/features/semesters/hooks/useSemesters";
import {
  createClass,
  createClassSubject,
  deleteClass,
  joinClass,
  listClassAssignments,
  listClasses,
  listClassStudents,
  listClassSubjects,
  updateClass,
} from "../services/classesApi";
import type { ClassCreatePayload, ClassUpdatePayload } from "../types/class";

export function useClassesList(enabled: boolean) {
  return useQuery({
    queryKey: ["classes"],
    queryFn: () => listClasses(),
    enabled,
  });
}

export function useSemestersList(enabled: boolean) {
  return useSemesters(undefined, enabled);
}

export function useClassStudents(classId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["class-students", classId],
    queryFn: () => listClassStudents(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useClassSubjects(classId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["class-subjects", classId],
    queryFn: () => listClassSubjects(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useClassAssignments(classId: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ["class-assignments", classId],
    queryFn: () => listClassAssignments(classId!),
    enabled: enabled && classId !== null,
  });
}

export function useCreateClass() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ClassCreatePayload) => createClass(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["assignment-classes"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateClass() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ClassUpdatePayload }) =>
      updateClass(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["assignment-classes"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteClass() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteClass(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["assignment-classes"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useJoinClass() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (joinCode: string) => joinClass(joinCode),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["classes"] });
      void qc.invalidateQueries({ queryKey: ["assignment-classes"] });
      void qc.invalidateQueries({ queryKey: ["assignments"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useCreateClassSubject(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createClassSubject(classId!, name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["class-subjects", classId] });
    },
  });
}

