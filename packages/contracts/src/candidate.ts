import { z } from "zod";
import {
  HttpUrlSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
} from "./common";
import {
  CollectionMethodSchema,
  CollectionStatusSchema,
  DeveloperRoleSchema,
  ExperienceLevelSchema,
  PlatformSchema,
} from "./roles";

/**
 * Safe platform handle validation preventing whitespace, URL paths, and dot traversal.
 */
export const PlatformHandleSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    "Handle may only contain letters, numbers, dots, underscores, and hyphens",
  )
  .refine((value) => value !== "." && value !== ".." && !value.includes(".."), {
    message: "Invalid handle format",
  });
export type PlatformHandle = z.infer<typeof PlatformHandleSchema>;

/**
 * Candidate profile update payload.
 */
export const UpdateCandidateProfileSchema = z.object({
  targetRole: DeveloperRoleSchema.optional(),
  experienceLevel: ExperienceLevelSchema.nullable().optional(),
  bio: z.string().trim().max(1000).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  portfolioUrl: HttpUrlSchema.nullable().optional(),
  deploymentUrls: z.array(HttpUrlSchema).max(5).optional(),
});
export type UpdateCandidateProfile = z.infer<
  typeof UpdateCandidateProfileSchema
>;

/**
 * Candidate profile DTO aligned with Prisma `CandidateProfile`.
 */
export const CandidateProfileSchema = z.object({
  id: IdSchema,
  userId: IdSchema,
  targetRole: DeveloperRoleSchema.nullable(),
  bio: z.string().nullable(),
  location: z.string().nullable(),
  deploymentUrls: z.array(HttpUrlSchema),
  experienceLevel: ExperienceLevelSchema.nullable(),
  portfolioUrl: HttpUrlSchema.nullable(),
  collectionStatus: CollectionStatusSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type CandidateProfile = z.infer<typeof CandidateProfileSchema>;

export const DeleteCandidateProfileResponseSchema = z.object({
  deleted: z.literal(true),
  id: IdSchema,
});

/**
 * Structured self-reported coding statistics for manual entry or API fallback.
 */
export const ManualPlatformStatsSchema = z.object({
  problemsSolved: z.number().int().min(0).max(50000),
  easySolved: z.number().int().min(0).max(50000).optional(),
  mediumSolved: z.number().int().min(0).max(50000).optional(),
  hardSolved: z.number().int().min(0).max(50000).optional(),
  contestRating: z.number().min(0).max(10000).optional(),
  maxRating: z.number().min(0).max(10000).optional(),
  globalRank: z.number().int().min(0).optional(),
  contestsParticipated: z.number().int().min(0).max(10000).optional(),
  streakDays: z.number().int().min(0).max(10000).optional(),
  codingScore: z.number().min(0).max(100000).optional(),
});
export type ManualPlatformStats = z.infer<typeof ManualPlatformStatsSchema>;

/**
 * Request payload to link or update a candidate's coding/developer platform account.
 */
export const LinkPlatformAccountSchema = z.object({
  platform: PlatformSchema,
  handle: z.union([PlatformHandleSchema, HttpUrlSchema]),
  profileUrl: HttpUrlSchema.optional(),
  manualStats: ManualPlatformStatsSchema.optional(),
});
export type LinkPlatformAccount = z.infer<typeof LinkPlatformAccountSchema>;

/**
 * Ownership verification challenge issued for supported platforms.
 */
export const PlatformVerificationChallengeSchema = z.object({
  platform: PlatformSchema,
  handle: PlatformHandleSchema,
  verificationToken: NonEmptyStringSchema,
  expiresAt: IsoDateTimeSchema,
  instructions: NonEmptyStringSchema,
});
export const ConfirmPlatformVerificationSchema = z
  .object({
    verificationToken: NonEmptyStringSchema.max(256).optional(),
  })
  .default({});

export type PlatformVerificationChallenge = z.infer<
  typeof PlatformVerificationChallengeSchema
>;

/**
 * Platform account DTO aligned with Prisma `PlatformAccount`.
 */
export const PlatformAccountSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  platform: PlatformSchema,
  collectionMethod: CollectionMethodSchema,
  handle: PlatformHandleSchema,
  profileUrl: HttpUrlSchema.nullable(),
  isVerified: z.boolean(),
  verificationToken: NonEmptyStringSchema.nullable(),
  verificationExpiresAt: IsoDateTimeSchema.nullable(),
  verifiedAt: IsoDateTimeSchema.nullable(),
  manualStats: ManualPlatformStatsSchema.nullable(),
  lastSyncedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type PlatformAccount = z.infer<typeof PlatformAccountSchema>;

export const DeletePlatformAccountResponseSchema = z.object({
  deleted: z.literal(true),
  platform: PlatformSchema,
});
