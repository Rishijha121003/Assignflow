import { ApiError, apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { ClassPolicyResponse, ClassPolicyUpdate } from "../types/policy";

export async function getClassPolicy(classId: number): Promise<ClassPolicyResponse | null> {
  try {
    return await apiFetch<ClassPolicyResponse>(API_ENDPOINTS.classes.policy(classId));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export function updateClassPolicy(
  classId: number,
  payload: ClassPolicyUpdate
): Promise<ClassPolicyResponse> {
  return apiFetch<ClassPolicyResponse>(API_ENDPOINTS.classes.policy(classId), {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

