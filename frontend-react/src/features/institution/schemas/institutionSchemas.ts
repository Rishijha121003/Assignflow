import { z } from "zod";

export const createDepartmentSchema = z.object({
  parent_unit_id: z.string().min(1, "Select a parent school."),
  name: z
    .string()
    .trim()
    .min(1, "Department name is required.")
    .max(150, "Department name must be at most 150 characters."),
  code: z
    .string()
    .trim()
    .max(50, "Code must be at most 50 characters.")
    .optional(),
});

export type CreateDepartmentFormValues = z.infer<typeof createDepartmentSchema>;

export const updateUnitSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Academic unit name is required.")
    .max(150, "Name must be at most 150 characters."),
  code: z
    .string()
    .trim()
    .max(50, "Code must be at most 50 characters.")
    .optional(),
});

export type UpdateUnitFormValues = z.infer<typeof updateUnitSchema>;

export const inviteTeacherSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(150, "Full name must be at most 150 characters."),
  email: z.string().trim().email("Enter a valid email address."),
});

export type InviteTeacherFormValues = z.infer<typeof inviteTeacherSchema>;

export const verifiedStudentSchema = z.object({
  email: z.string().trim().email("Enter a valid student email address."),
  roll_number: z.string().trim().max(64, "Roll number must be at most 64 characters.").optional(),
  full_name: z.string().trim().max(150, "Full name must be at most 150 characters.").optional(),
});

export type VerifiedStudentFormValues = z.infer<typeof verifiedStudentSchema>;

export const createTeacherSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(150, "Full name must be at most 150 characters."),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters."),
});

export type CreateTeacherFormValues = z.infer<typeof createTeacherSchema>;

export const unitSemesterSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Semester name is required.")
      .max(100, "Semester name must be at most 100 characters."),
    academic_year: z
      .string()
      .trim()
      .min(1, "Academic year is required.")
      .max(50, "Academic year must be at most 50 characters."),
    start_date: z.string().min(1, "Start date is required."),
    end_date: z.string().min(1, "End date is required."),
    status: z.enum(["active", "completed", "archived"]),
    program: z.string().trim().max(100, "Program must be at most 100 characters.").optional(),
  })
  .refine((data) => !data.start_date || !data.end_date || data.start_date <= data.end_date, {
    message: "End date must be on or after start date.",
    path: ["end_date"],
  });

export type UnitSemesterFormValues = z.infer<typeof unitSemesterSchema>;

export const unitClassSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Class name is required.")
    .max(150, "Class name must be at most 150 characters."),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be at most 1000 characters.")
    .optional(),
  semester_id: z.string().optional(),
});

export type UnitClassFormValues = z.infer<typeof unitClassSchema>;

export const unitSubjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Subject name is required.")
    .max(100, "Subject name must be at most 100 characters."),
});

export type UnitSubjectFormValues = z.infer<typeof unitSubjectSchema>;

export const enrollStudentSchema = z
  .object({
    mode: z.enum(["email", "student_id"]),
    email: z.string().trim().optional(),
    student_id: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "email") {
      const parsed = z.string().email().safeParse(data.email ?? "");
      if (!parsed.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid student email address.",
          path: ["email"],
        });
      }
    } else {
      const num = Number(data.student_id ?? "");
      if (!data.student_id || !Number.isInteger(num) || num <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid numeric student ID.",
          path: ["student_id"],
        });
      }
    }
  });

export type EnrollStudentFormValues = z.infer<typeof enrollStudentSchema>;
