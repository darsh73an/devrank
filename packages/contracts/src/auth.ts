import { z } from "zod";
import {
  EmailSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
} from "./common";
import {
  CollectionStatusSchema,
  DeveloperRoleSchema,
  ExperienceLevelSchema,
  UserRoleSchema,
} from "./roles";

/**
 * Onboarding role selection payload (admin cannot be self-selected).
 */
export const SelectUserRoleSchema = z.object({
  role: z.enum(["candidate", "recruiter"]),
  invitationToken: NonEmptyStringSchema.max(256).optional(),
});
export type SelectUserRole = z.infer<typeof SelectUserRoleSchema>;

/**
 * Admin payload to create a recruiter invitation.
 */
export const CreateRecruiterInvitationSchema = z.object({
  email: EmailSchema,
  companyName: NonEmptyStringSchema.max(120),
  expiresInDays: z.number().int().min(1).max(90).default(7),
});
export type CreateRecruiterInvitation = z.infer<
  typeof CreateRecruiterInvitationSchema
>;

/**
 * Recruiter payload to accept an invitation token.
 */
export const AcceptRecruiterInvitationSchema = z.object({
  token: NonEmptyStringSchema.max(256),
  title: NonEmptyStringSchema.max(120).optional(),
});
export type AcceptRecruiterInvitation = z.infer<
  typeof AcceptRecruiterInvitationSchema
>;

/**
 * Recruiter invitation DTO aligned with Prisma `RecruiterInvitation`.
 */
export const RecruiterInvitationSchema = z.object({
  id: IdSchema,
  email: EmailSchema,
  invitedByUserId: IdSchema.nullable(),
  companyName: NonEmptyStringSchema,
  token: NonEmptyStringSchema,
  expiresAt: IsoDateTimeSchema,
  acceptedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type RecruiterInvitation = z.infer<typeof RecruiterInvitationSchema>;

/**
 * Nested candidate profile summary returned by `/api/v1/auth/me`.
 */
export const AuthCandidateProfileSummarySchema = z.object({
  id: IdSchema,
  targetRole: DeveloperRoleSchema.nullable(),
  experienceLevel: ExperienceLevelSchema.nullable(),
  collectionStatus: CollectionStatusSchema,
});
export type AuthCandidateProfileSummary = z.infer<
  typeof AuthCandidateProfileSummarySchema
>;

/**
 * Nested recruiter profile summary returned by `/api/v1/auth/me`.
 */
export const AuthRecruiterProfileSummarySchema = z.object({
  id: IdSchema,
  companyName: NonEmptyStringSchema.nullable(),
  title: NonEmptyStringSchema.nullable(),
});
export type AuthRecruiterProfileSummary = z.infer<
  typeof AuthRecruiterProfileSummarySchema
>;

/**
 * Authenticated user session DTO returned by `/api/v1/auth/me`.
 */
export const AuthMeResponseSchema = z.object({
  id: IdSchema,
  clerkUserId: NonEmptyStringSchema,
  email: EmailSchema.nullable(),
  name: NonEmptyStringSchema.nullable(),
  role: UserRoleSchema,
  onboardingComplete: z.boolean(),
  candidateProfile: AuthCandidateProfileSummarySchema.nullable(),
  recruiterProfile: AuthRecruiterProfileSummarySchema.nullable(),
});
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;
