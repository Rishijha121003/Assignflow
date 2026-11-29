import { apiFetch } from "@/lib/api/client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { AssignmentFormValues } from "../schemas/assignmentSchemas";
import type {
  AssignmentResponse,
  ClassOption,
  EffectivePolicyResponse,
  GradeSubmissionPayload,
  ReleaseGradesResponse,
  StudentSubmissionListItem,
  SubmissionResponse,
  SubmissionVersionResponse,
} from "../types/assignment";

export interface AssignmentSaveInput {
  values: AssignmentFormValues;
  file?: File | null;
}

function toIsoUtc(localDatetime: string): string {
  const parsed = new Date(localDatetime);
  if (Number.isNaN(parsed.getTime())) return localDatetime;
  return parsed.toISOString();
}

export function listAssignments(params?: { class_id?: number; status?: string }): Promise<AssignmentResponse[]> {
  const search = new URLSearchParams();
  if (params?.class_id) search.set("class_id", String(params.class_id));
  const qs = search.toString();
  return apiFetch<AssignmentResponse[]>(qs ? `${API_ENDPOINTS.assignments.list}?${qs}` : API_ENDPOINTS.assignments.list);
}

export function listAssignmentClasses(): Promise<ClassOption[]> {
  return apiFetch<ClassOption[]>(API_ENDPOINTS.classes.list);
}

function buildAssignmentFormData(
  values: AssignmentFormValues,
  file: File,
  mode: "create" | "update"
): FormData {
  const formData = new FormData();
  formData.append("title", values.title.trim());
  formData.append("subject", values.subject.trim());

  const trimmedDescription = values.description?.trim() ?? "";
  if (mode === "create") {
    if (trimmedDescription) formData.append("description", trimmedDescription);
  } else {
    formData.append("description", trimmedDescription);
  }

  formData.append("due_date", toIsoUtc(values.due_date));
  formData.append("status", values.status);

  if (mode === "create") {
    if (values.class_id) formData.append("class_id", values.class_id);
  } else {
    formData.append("class_id", values.class_id ? values.class_id : "null");
  }

  formData.append("assignment_type", values.assignment_type);
  formData.append("max_marks", String(Number(values.max_marks)));
  formData.append("unit", String(Number(values.unit)));
  formData.append("allow_late", String(Boolean(values.allow_late)));
  formData.append("grace_period_minutes", String(Number(values.grace_period_minutes)));
  formData.append("late_penalty_percent", String(Number(values.late_penalty_percent)));
  formData.append("resubmission_policy", values.resubmission_policy);
  formData.append("file", file);
  return formData;
}

export function createAssignment(input: AssignmentSaveInput): Promise<AssignmentResponse> {
  const { values, file } = input;
  if (file) {
    return apiFetch<AssignmentResponse>(API_ENDPOINTS.assignments.list, {
      method: "POST",
      body: buildAssignmentFormData(values, file, "create"),
    });
  }

  return apiFetch<AssignmentResponse>(API_ENDPOINTS.assignments.list, {
    method: "POST",
    body: JSON.stringify({
      title: values.title.trim(),
      subject: values.subject.trim(),
      description: values.description?.trim() || null,
      due_date: toIsoUtc(values.due_date),
      status: values.status,
      class_id: values.class_id ? Number(values.class_id) : null,
      assignment_type: values.assignment_type,
      max_marks: Number(values.max_marks),
      unit: Number(values.unit),
      allow_late: values.allow_late,
      grace_period_minutes: Number(values.grace_period_minutes),
      late_penalty_percent: Number(values.late_penalty_percent),
      resubmission_policy: values.resubmission_policy,
    }),
  });
}

export function updateAssignment(id: number, input: AssignmentSaveInput): Promise<AssignmentResponse> {
  const { values, file } = input;
  if (file) {
    return apiFetch<AssignmentResponse>(API_ENDPOINTS.assignments.detail(id), {
      method: "PUT",
      body: buildAssignmentFormData(values, file, "update"),
    });
  }

  return apiFetch<AssignmentResponse>(API_ENDPOINTS.assignments.detail(id), {
    method: "PUT",
    body: JSON.stringify({
      title: values.title.trim(),
      subject: values.subject.trim(),
      description: values.description?.trim() || null,
      due_date: toIsoUtc(values.due_date),
      status: values.status,
      class_id: values.class_id ? Number(values.class_id) : null,
      assignment_type: values.assignment_type,
      max_marks: Number(values.max_marks),
      unit: Number(values.unit),
      allow_late: values.allow_late,
      grace_period_minutes: Number(values.grace_period_minutes),
      late_penalty_percent: Number(values.late_penalty_percent),
      resubmission_policy: values.resubmission_policy,
    }),
  });
}

export function publishAssignment(id: number): Promise<AssignmentResponse> {
  return apiFetch<AssignmentResponse>(API_ENDPOINTS.assignments.detail(id), {
    method: "PATCH",
    body: JSON.stringify({ status: "active" }),
  });
}

export function deleteAssignment(id: number): Promise<void> {
  return apiFetch<void>(API_ENDPOINTS.assignments.detail(id), {
    method: "DELETE",
  });
}

export function listAssignmentSubmissions(assignmentId: number): Promise<SubmissionResponse[]> {
  return apiFetch<SubmissionResponse[]>(API_ENDPOINTS.assignments.submissions(assignmentId));
}

export function getMySubmission(assignmentId: number): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(`${API_ENDPOINTS.assignments.submissions(assignmentId)}/me`);
}

export function listMySubmissions(): Promise<StudentSubmissionListItem[]> {
  return apiFetch<StudentSubmissionListItem[]>(API_ENDPOINTS.submissions.list);
}

export function getSubmissionVersions(submissionId: number): Promise<SubmissionVersionResponse[]> {
  return apiFetch<SubmissionVersionResponse[]>(`${API_ENDPOINTS.submissions.list}/${submissionId}/versions`);
}

export function getEffectivePolicy(assignmentId: number): Promise<EffectivePolicyResponse> {
  return apiFetch<EffectivePolicyResponse>(API_ENDPOINTS.assignments.effectivePolicy(assignmentId));
}

export function submitAssignmentWork(
  assignmentId: number,
  file: File,
  notes?: string
): Promise<SubmissionResponse> {
  const formData = new FormData();
  formData.append("file", file);
  if (notes?.trim()) {
    formData.append("notes", notes.trim());
  }
  return apiFetch<SubmissionResponse>(API_ENDPOINTS.assignments.submissions(assignmentId), {
    method: "POST",
    body: formData,
  });
}

export function gradeSubmission(
  assignmentId: number,
  submissionId: number,
  payload: GradeSubmissionPayload
): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(
    `${API_ENDPOINTS.assignments.submissions(assignmentId)}/${submissionId}/grade`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export function releaseSingleSubmissionGrade(
  assignmentId: number,
  submissionId: number
): Promise<SubmissionResponse> {
  return apiFetch<SubmissionResponse>(
    `${API_ENDPOINTS.assignments.submissions(assignmentId)}/${submissionId}/release`,
    {
      method: "POST",
    }
  );
}

export function releaseAssignmentGrades(assignmentId: number): Promise<ReleaseGradesResponse> {
  return apiFetch<ReleaseGradesResponse>(
    `${API_ENDPOINTS.assignments.detail(assignmentId)}/release-grades`,
    {
      method: "POST",
    }
  );
}

