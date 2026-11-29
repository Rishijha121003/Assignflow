import { z } from "zod";

export const classFormSchema = z.object({
  name: z.string().trim().min(1, "Class name is required").max(150, "Max 150 characters"),
  description: z.string().max(1000, "Max 1000 characters").optional(),
  semester_id: z.string().optional(),
});

export type ClassFormValues = z.infer<typeof classFormSchema>;

export const joinClassSchema = z.object({
  join_code: z
    .string()
    .trim()
    .min(1, "Invite code is required")
    .max(20, "Invite code must be 20 characters or fewer"),
});

export type JoinClassFormValues = z.infer<typeof joinClassSchema>;

export const subjectFormSchema = z.object({
  name: z.string().trim().min(1, "Subject name is required").max(100, "Max 100 characters"),
});

export type SubjectFormValues = z.infer<typeof subjectFormSchema>;

