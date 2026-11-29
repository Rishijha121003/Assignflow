import { z } from "zod";

export const semesterFormSchema = z
  .object({
    name: z.string().trim().min(1, "Semester name is required").max(100, "Max 100 characters"),
    academic_year: z
      .string()
      .trim()
      .min(1, "Academic year is required")
      .max(50, "Max 50 characters"),
    start_date: z.string().min(1, "Start date is required"),
    end_date: z.string().min(1, "End date is required"),
    status: z.enum(["active", "completed", "archived"]),
    program: z.string().trim().max(100, "Max 100 characters").optional(),
  })
  .refine((data) => data.start_date <= data.end_date, {
    message: "Start date must be before or equal to end date.",
    path: ["end_date"],
  });

export type SemesterFormValues = z.infer<typeof semesterFormSchema>;

