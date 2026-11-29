import { apiFetch, downloadAuthenticatedFile } from "@/lib/api/client";
import { API_BASE, API_ENDPOINTS } from "@/lib/api/endpoints";
import type { ResourceFormValues } from "../schemas/resourceSchemas";
import type { ClassResourceResponse } from "../types/resource";

export function listClassResources(
  classId: number,
  params?: { subjectId?: number; category?: string }
): Promise<ClassResourceResponse[]> {
  const search = new URLSearchParams();
  if (params?.subjectId) search.set("subject_id", String(params.subjectId));
  if (params?.category) search.set("category", params.category);
  const qs = search.toString();
  const base = API_ENDPOINTS.classes.resources(classId);
  return apiFetch<ClassResourceResponse[]>(qs ? `${base}?${qs}` : base);
}

export function createClassResource(
  classId: number,
  values: ResourceFormValues,
  file: File | null
): Promise<ClassResourceResponse> {
  const url = API_ENDPOINTS.classes.resources(classId);
  if (file) {
    const formData = new FormData();
    formData.append("title", values.title.trim());
    if (values.description?.trim()) formData.append("description", values.description.trim());
    formData.append("category", values.category);
    if (values.subject_id) formData.append("subject_id", values.subject_id);
    if (values.external_url?.trim()) formData.append("external_url", values.external_url.trim());
    formData.append("file", file);
    return apiFetch<ClassResourceResponse>(url, {
      method: "POST",
      body: formData,
    });
  }

  return apiFetch<ClassResourceResponse>(url, {
    method: "POST",
    body: JSON.stringify({
      title: values.title.trim(),
      description: values.description?.trim() || null,
      category: values.category,
      subject_id: values.subject_id ? Number(values.subject_id) : null,
      external_url: values.external_url?.trim() || null,
    }),
  });
}

export function deleteClassResource(resourceId: number): Promise<void> {
  return apiFetch<void>(`${API_BASE}/api/resources/${resourceId}`, {
    method: "DELETE",
  });
}

export function downloadClassResource(resourceId: number, fallbackName: string): Promise<string> {
  return downloadAuthenticatedFile(
    `${API_BASE}/api/resources/${resourceId}/download`,
    fallbackName
  );
}

