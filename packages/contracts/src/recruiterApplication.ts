import { z } from "zod";
import {
  EmailSchema,
  HttpUrlSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
} from "./common";
import { RecruiterInvitationSchema } from "./auth";

const short = NonEmptyStringSchema.max(120);
const website = z
  .string()
  .trim()
  .max(2048)
  .pipe(HttpUrlSchema)
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }, "Enter a website address without credentials.");
function linkedin(kind: "in" | "company") {
  return website.refine((value) => {
    const url = new URL(value);
    return (
      (url.hostname === "linkedin.com" ||
        url.hostname.endsWith(".linkedin.com")) &&
      url.pathname.startsWith(`/${kind}/`) &&
      Boolean(url.pathname.split("/")[2])
    );
  }, `Enter a LinkedIn /${kind}/ URL.`);
}

export const RecruiterApplicationInputSchema = z.strictObject({
  fullName: short,
  designation: short,
  linkedin: linkedin("in"),
  contact: z.string().trim().max(180).optional(),
  companyName: short,
  website,
  industry: short,
  size: short,
  location: short,
  companyLinkedin: linkedin("company"),
  roles: NonEmptyStringSchema.max(1000),
  levels: short,
  requirements: NonEmptyStringSchema.max(2000),
  volume: short,
  motivation: NonEmptyStringSchema.max(2000),
  accurate: z.literal(true),
  terms: z.literal(true),
});
export type RecruiterApplicationInput = z.infer<
  typeof RecruiterApplicationInputSchema
>;
export const ApplicationStatusSchema = z.enum([
  "Pending",
  "Approved",
  "Rejected",
]);
export const ApplicationSummarySchema = z.object({
  id: IdSchema,
  status: ApplicationStatusSchema,
  cancelled: z.boolean().optional(),
  invitationState: z
    .enum(["active", "revoked", "expired", "accepted"])
    .optional(),
  email: EmailSchema,
  companyName: short,
  fullName: short,
  createdAt: IsoDateTimeSchema,
  reviewedAt: IsoDateTimeSchema.nullable(),
});
export const ApplicationReviewSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("Approved") }),
  z.strictObject({
    status: z.literal("Rejected"),
    reason: z.string().trim().max(2000).optional(),
  }),
]);
export const AdminApplicationSchema = ApplicationSummarySchema.extend({
  details: RecruiterApplicationInputSchema,
  reviewNote: z.string().nullable(),
  history: z.array(
    z.object({
      action: z.string(),
      createdAt: IsoDateTimeSchema,
      actorUserId: IdSchema.nullable(),
    }),
  ),
  invitation: RecruiterInvitationSchema.nullable(),
});
export const ApplicationListSchema = z.object({
  items: z.array(ApplicationSummarySchema),
  hasMore: z.boolean(),
});
