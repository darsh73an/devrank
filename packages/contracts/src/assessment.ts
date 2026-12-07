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
  PlatformSchema,
} from "./roles";

/**
 * Request payload to enqueue a candidate data-collection and scoring run.
 */
export const TriggerCollectionRunSchema = z.object({
  forceRefresh: z.boolean().default(false),
});
export type TriggerCollectionRun = z.infer<typeof TriggerCollectionRunSchema>;

/**
 * Collection run DTO aligned with Prisma `CollectionRun`.
 */
export const CollectionRunSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  status: CollectionStatusSchema,
  triggeredBy: NonEmptyStringSchema.nullable(),
  startedAt: IsoDateTimeSchema.nullable(),
  completedAt: IsoDateTimeSchema.nullable(),
  errorMessage: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type CollectionRun = z.infer<typeof CollectionRunSchema>;

/**
 * Ordered step log entry emitted during an asynchronous collection run.
 */
export const CollectionEventLogSchema = z.object({
  step: NonEmptyStringSchema,
  status: CollectionStatusSchema,
  message: NonEmptyStringSchema,
  platform: PlatformSchema.nullable().optional(),
  timestamp: IsoDateTimeSchema,
});
export type CollectionEventLog = z.infer<typeof CollectionEventLogSchema>;

/**
 * Candidate collection status polling DTO combining latest run, progress, logs, and manual fallbacks.
 */
export const CollectionStatusResponseSchema = z.object({
  candidateProfileId: IdSchema,
  collectionStatus: CollectionStatusSchema,
  latestRun: CollectionRunSchema.nullable(),
  progressPercentage: z.number().min(0).max(100),
  logs: z.array(CollectionEventLogSchema),
  manualFallbackPlatforms: z.array(PlatformSchema),
});
export type CollectionStatusResponse = z.infer<
  typeof CollectionStatusResponseSchema
>;

export const CollectionUpstreamIssueSchema = z.object({
  reason: z.enum([
    "rate_limited",
    "timeout",
    "network_error",
    "http_error",
    "invalid_response",
    "not_found",
    "graphql_error",
    "access_unavailable",
    "invalid_url",
    "unsupported_protocol",
    "credentials_not_allowed",
    "unsafe_port",
    "blocked_address",
    "dns_failed",
    "request_failed",
    "response_too_large",
    "http_status",
    "invalid_redirect",
    "redirect_loop",
    "too_many_redirects",
  ]),
  status: z.number().int().min(100).max(599).optional(),
  retryAt: IsoDateTimeSchema.optional(),
});

export function collectionEvidenceIssueMessage(
  reason: z.infer<typeof CollectionUpstreamIssueSchema>["reason"],
) {
  return `Evidence incomplete (${reason}).`;
}

export const CollectionFailureCodeSchema = z.enum([
  "consent_required",
  "target_role_required",
  "collection_in_progress",
  "cooldown",
  "upstream_retry",
  "worker_error",
  "stalled",
]);

export const CollectionFailureSchema = z.object({
  code: CollectionFailureCodeSchema,
  platform: PlatformSchema.optional(),
  issue: CollectionUpstreamIssueSchema.optional(),
  retryAt: IsoDateTimeSchema.optional(),
  attempt: z.number().int().positive().optional(),
});

/** A durable, sanitized failed job in the administrator's dead-letter view. */
export const CollectionDeadLetterSchema = z.object({
  jobId: IdSchema,
  collectionRunId: IdSchema,
  candidateProfileId: IdSchema,
  status: z.literal("failed"),
  createdAt: IsoDateTimeSchema,
  completedAt: IsoDateTimeSchema.nullable(),
  failure: CollectionFailureSchema,
});

/**
 * Platform snapshot DTO aligned with Prisma `PlatformSnapshot`.
 */
export const PlatformSnapshotSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  platform: PlatformSchema,
  collectionMethod: CollectionMethodSchema,
  rawPayload: z.record(z.string(), z.unknown()),
  normalizedMetrics: z.record(z.string(), z.unknown()),
  trustWeight: z.number().min(0).max(1),
  fetchedAt: IsoDateTimeSchema,
  createdAt: IsoDateTimeSchema,
});
export type PlatformSnapshot = z.infer<typeof PlatformSnapshotSchema>;

/**
 * Lightweight platform snapshot summary omitting raw external payloads.
 */
export const PlatformSnapshotSummarySchema = PlatformSnapshotSchema.omit({
  rawPayload: true,
});
export type PlatformSnapshotSummary = z.infer<
  typeof PlatformSnapshotSummarySchema
>;

const qualitySha = z.string().regex(/^[a-f0-9]{40}$/i);
const qualityCount = z.number().int().nonnegative();
const qualityFile = z.object({
  path: z.string().min(1),
  blobSha: qualitySha,
});
export const RepositoryQualityFlagSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("template_enabled") }),
  z.object({
    kind: z.literal("trivial_implementation"),
    files: qualityFile.array().min(1).max(3),
  }),
  z.object({
    kind: z.literal("repetitive_source"),
    sourceFiles: qualityCount,
    matchingFiles: qualityCount,
    files: qualityFile.array().min(1).max(5),
  }),
  z.object({
    kind: z.literal("limited_commit_diversity"),
    comparedPairs: qualityCount,
    unchangedPairs: qualityCount,
    sampleHeadSha: qualitySha,
    completeAuthoredChain: z.boolean(),
  }),
  z.object({
    kind: z.literal("shared_source"),
    sourceBlobs: qualityCount,
    files: qualityFile.array().length(3),
    relatedRepositories: z.string().array().min(1).max(5),
    matchingRepositories: qualityCount,
  }),
]);
export type RepositoryQualityFlag = z.infer<typeof RepositoryQualityFlagSchema>;

/**
 * Technical signals detected by scanning a candidate's repository.
 */
export const RepositoryDetectedSignalsSchema = z
  .object({
    frontendFrameworks: z.array(NonEmptyStringSchema).default([]),
    backendFrameworks: z.array(NonEmptyStringSchema).default([]),
    databases: z.array(NonEmptyStringSchema).default([]),
    hasApiRoutes: z.boolean().default(false),
    hasDatabaseEvidence: z.boolean().default(false),
    hasTests: z.boolean().default(false),
    hasDocker: z.boolean().default(false),
    hasReadme: z.boolean().default(false),
    hasCi: z.boolean().default(false),
    isMonorepo: z.boolean().default(false),
    signals: z.array(NonEmptyStringSchema).default([]),
    qualityFlags: RepositoryQualityFlagSchema.array().max(5).optional(),
  })
  .catchall(z.unknown());
export type RepositoryDetectedSignals = z.infer<
  typeof RepositoryDetectedSignalsSchema
>;

/**
 * Repository evidence DTO aligned with Prisma `RepositoryEvidence`.
 */
export const RepositoryEvidenceSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  repoFullName: NonEmptyStringSchema,
  repoUrl: HttpUrlSchema,
  description: z.string().nullable(),
  primaryLanguage: z.string().nullable(),
  stars: z.number().int().min(0),
  forks: z.number().int().min(0),
  isFork: z.boolean(),
  commitCount: z.number().int().min(0),
  lastPushedAt: IsoDateTimeSchema.nullable(),
  detectedSignals: RepositoryDetectedSignalsSchema,
  qualityScore: z.number().min(0).max(100),
  isDuplicate: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type RepositoryEvidence = z.infer<typeof RepositoryEvidenceSchema>;

/**
 * Deployment URL verification DTO aligned with Prisma `DeploymentVerification`.
 */
export const DeploymentVerificationSchema = z.object({
  id: IdSchema,
  candidateProfileId: IdSchema,
  collectionRunId: IdSchema,
  url: HttpUrlSchema,
  isReachable: z.boolean(),
  httpStatus: z.number().int().min(100).max(599).nullable(),
  responseTimeMs: z.number().int().min(0).nullable(),
  hasSsl: z.boolean(),
  verifiedAt: IsoDateTimeSchema,
  createdAt: IsoDateTimeSchema,
});
export type DeploymentVerification = z.infer<
  typeof DeploymentVerificationSchema
>;
