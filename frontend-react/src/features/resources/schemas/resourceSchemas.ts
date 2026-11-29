import { z } from "zod";
import { MAX_UPLOAD_BYTES } from "@/features/assignments/schemas/assignmentSchemas";

export const resourceFormSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200, "Max 200 characters"),
  description: z.string().optional(),
  category: z.enum(["General", "Syllabus", "Lab Manual", "Lecture Notes", "Reference"]),
  subject_id: z.string().optional(),
  external_url: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const parsed = new URL(val);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Must be a valid http:// or https:// URL" }
    ),
});

export type ResourceFormValues = z.infer<typeof resourceFormSchema>;

export function validateResourceFile(file: File | null): string | null {
  if (!file) return null;
  if (file.size === 0) return "The selected file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return "Resource file cannot exceed 10MB.";
  return null;
}

