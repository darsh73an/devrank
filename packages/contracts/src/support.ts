import { z } from "zod";
export const supportCategory = z.enum([
  "Account and authentication",
  "Developer evaluation and scoring",
  "Platform linking and verification",
  "Recruiter application and approval",
  "Recruiter dashboard and hiring",
  "Technical issues",
  "Privacy and data requests",
  "Feedback and suggestions",
  "General enquiries",
]);
export const supportMessage = z.string().trim().min(1).max(6000);
export const supportSubmission = z
  .object({
    submissionKey: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email().max(254),
    category: supportCategory,
    subject: z.string().trim().min(1).max(160),
    message: supportMessage,
    website: z.literal("").optional(),
  })
  .strict();
export const supportStatus = z.enum([
  "Open",
  "InProgress",
  "Resolved",
  "Closed",
]);
export const supportPriority = z.enum(["Low", "Normal", "High", "Urgent"]);
export const supportChange = z
  .object({
    status: supportStatus.optional(),
    priority: supportPriority.optional(),
  })
  .strict()
  .refine((x) => x.status || x.priority);
export const supportReply = z.object({ message: supportMessage }).strict();
export const supportQuery = z
  .object({
    q: z.string().trim().max(160).optional(),
    category: supportCategory.optional(),
    status: supportStatus.optional(),
    priority: supportPriority.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();
export const ticketReference = z.string().uuid();
