import { z } from "zod";

export const assignmentFormSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200, "Max 200 characters"),
  subject: z.string().trim().min(1, "Subject is required").max(100, "Max 100 characters"),
  subject_id: z.string().optional(),
  description: z.string().optional(),
  due_date: z.string().min(1, "Due date is required"),
  status: z.enum(["active", "draft", "closed"]),
  class_id: z.string().optional(),
  assignment_type: z.enum(["Assignment", "Test", "Quiz", "Lab", "Project"]),
  max_marks: z.coerce
    .number()
    .positive("Max marks must be greater than 0")
    .max(1000, "Max marks cannot exceed 1000"),
  unit: z.coerce.number().int().min(1, "Unit must be at least 1"),
  allow_late: z.boolean(),
  grace_period_minutes: z.coerce.number().int().min(0, "Must be 0 or greater"),
  late_penalty_percent: z.coerce.number().min(0).max(100, "Must be between 0 and 100"),
  resubmission_policy: z.enum(["approval_only", "until_due"]),
});

export type AssignmentFormValues = z.infer<typeof assignmentFormSchema>;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB matching backend settings.MAX_UPLOAD_SIZE_MB
export const ALLOWED_SUBMISSION_EXTENSIONS = [".pdf", ".docx", ".doc", ".txt", ".zip"] as const;

export function validateQuestionPdfFile(file: File | null): string | null {
  if (!file) return null;
  if (file.size === 0) return "The selected PDF file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return "Question PDF cannot exceed 10MB.";
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return "Assignment attachment must be a PDF file (.pdf).";
  }
  return null;
}

export function validateSubmissionFile(file: File | null): string | null {
  if (!file) return "Please select a file to submit.";
  if (file.size === 0) return "The selected file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return "Submission file cannot exceed 10MB.";
  const lower = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_SUBMISSION_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return "Supported formats: PDF, DOCX, DOC, TXT, and ZIP.";
  }
  return null;
}

export const gradeFormSchema = z.object({
  grade: z.coerce.number().min(0, "Grade cannot be negative"),
  feedback: z.string().optional(),
  feedback_tags: z.string().optional(),
  is_draft: z.boolean(),
});

export type GradeFormValues = z.infer<typeof gradeFormSchema>;

