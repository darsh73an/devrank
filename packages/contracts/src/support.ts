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
    scoreId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,128}$/)
      .optional(),
    component: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,80}$/)
      .optional(),
    website: z.literal("").optional(),
  })
  .strict()
  .refine((data) => !!data.scoreId === !!data.component);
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

export const guestDraft = supportReply.extend({
  kind: z.literal("guestDraft"),
});
export const guestOutcome = z
  .object({
    replyId: z.string().min(1).max(128),
    outcome: z.enum(["StaffConfirmed", "Failed"]),
    confirmed: z.literal(true),
  })
  .strict();
