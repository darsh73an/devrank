import { z } from "zod";
import {
  HttpUrlSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
} from "./common";
import { PlatformFailureReasonSchema } from "./platformFailures";
import {
  CollectionMethodSchema,
  CollectionStatusSchema,
  DeveloperRoleSchema,
  ExperienceLevelSchema,
  PLATFORM_METADATA,
  PlatformSchema,
  type Platform,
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

export function invalidPlatformHandleMessage(platform: Platform) {
  return `Enter a ${PLATFORM_METADATA[platform].displayName} handle (1–100 characters). Use letters, numbers, dots, underscores, or hyphens. A dot alone or consecutive dots are invalid. You can also paste your public profile URL.`;
}

export const PlatformErrorDetailsSchema = z.object({
  reason: z.enum([
    "invalid_handle",
    "invalid_profile_url",
    "profile_url_mismatch",
    "unsupported_platform",
    "account_not_linked",
    "duplicate_account",
    "already_verified",
    "cross_link_required",
    "ownership_unavailable",
    "github_verification_required",
    "challenge_required",
    "challenge_expired",
    "challenge_mismatch",
    "token_not_found",
    "account_changed",
    "profile_unavailable",
    "upstream_unavailable",
  ]),
  upstreamReason: PlatformFailureReasonSchema.optional(),
  retryAt: IsoDateTimeSchema.optional(),
});
export type PlatformErrorReason = z.infer<
  typeof PlatformErrorDetailsSchema
>["reason"];

export const CandidateOnboardingStepSchema = z.enum([
  "role",
  "profile",
  "platforms",
  "verification",
  "resume",
  "projects",
  "consent",
  "evaluation",
]);
export type CandidateOnboardingStep = z.infer<
  typeof CandidateOnboardingStepSchema
>;

const CandidatePublicUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .pipe(HttpUrlSchema)
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }, "Use a public URL without embedded credentials");

/**
 * Candidate profile update payload.
 */
export const UpdateCandidateProfileSchema = z.object({
  onboardingStep: CandidateOnboardingStepSchema.optional(),
  targetRole: DeveloperRoleSchema.optional(),
  experienceLevel: ExperienceLevelSchema.nullable().optional(),
  bio: z.string().trim().max(1000).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  portfolioUrl: CandidatePublicUrlSchema.nullable().optional(),
  deploymentUrls: z.array(CandidatePublicUrlSchema).max(5).optional(),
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
  onboardingStep: CandidateOnboardingStepSchema.default("role"),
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
  sqlBadge: z.string().trim().min(1).max(60).optional(),
  languageSkills: z.string().trim().min(1).max(240).optional(),
  certifications: z.string().trim().min(1).max(240).optional(),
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

export const PLATFORM_VERIFICATION_INSTRUCTIONS = {
  github: "Add the token to your public GitHub bio or display name.",
  codeforces: "Add the token to your public Codeforces first or last name.",
  codewars: "Add the token to your public Codewars name.",
  atcoder: "Add the token to your public AtCoder affiliation.",
} as const;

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
export const PlatformOwnershipStatusSchema = z.enum([
  "linked",
  "cross_referenced",
  "verified",
  "expired",
  "revoked",
  "reverification_required",
]);

export const PlatformAccountSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  platform: PlatformSchema,
  collectionMethod: CollectionMethodSchema,
  handle: PlatformHandleSchema,
  profileUrl: HttpUrlSchema.nullable(),
  isVerified: z.boolean(),
  ownershipStatus: PlatformOwnershipStatusSchema.optional(),
  ownershipExpiresAt: IsoDateTimeSchema.nullable().optional(),
  crossReferencedAt: IsoDateTimeSchema.nullable().optional(),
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

export const platformOwnershipLabels = {
  linked: "Ownership unverified",
  cross_referenced: "Cross-referenced",
  verified: "Ownership verified",
  expired: "Ownership expired",
  revoked: "Ownership revoked",
  reverification_required: "Reverification required",
} as const;

export function platformOwnershipStatus(account: PlatformAccount) {
  if (
    account.ownershipStatus === "verified" &&
    account.ownershipExpiresAt &&
    Date.parse(account.ownershipExpiresAt) <= Date.now()
  )
    return "expired";
  return (
    account.ownershipStatus ??
    (account.isVerified ? "reverification_required" : "linked")
  );
}
