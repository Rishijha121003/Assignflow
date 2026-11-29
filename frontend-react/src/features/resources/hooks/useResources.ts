import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ResourceFormValues } from "../schemas/resourceSchemas";
import {
  createClassResource,
  deleteClassResource,
  listClassResources,
} from "../services/resourcesApi";

export function useClassResources(
  classId: number | null,
  subjectId: number | undefined,
  category: string | undefined,
  enabled: boolean
) {
  return useQuery({
    queryKey: ["class-resources", classId, subjectId ?? "all", category ?? "all"],
    queryFn: () => listClassResources(classId!, { subjectId, category }),
    enabled: enabled && classId !== null,
  });
}

export function useCreateClassResource(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ values, file }: { values: ResourceFormValues; file: File | null }) =>
      createClassResource(classId!, values, file),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["class-resources", classId] });
    },
  });
}

export function useDeleteClassResource(classId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (resourceId: number) => deleteClassResource(resourceId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["class-resources", classId] });
    },
  });
}

