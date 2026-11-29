import { z } from "zod";

export const revokeVerificationSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Audit reason must be at least 5 characters")
    .max(500, "Audit reason cannot exceed 500 characters"),
});

export type RevokeVerificationFormValues = z.infer<typeof revokeVerificationSchema>;

