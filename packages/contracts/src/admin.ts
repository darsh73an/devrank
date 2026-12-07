import { z } from "zod";
import {
  EmailSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
  PaginationQuerySchema,
} from "./common";
import {
  CollectionFailureCodeSchema,
  CollectionUpstreamIssueSchema,
} from "./assessment";
import {
  CollectionStatusSchema,
  PlatformSchema,
  UserRoleSchema,
} from "./roles";

/**
 * Audit log entry DTO aligned with Prisma `AuditLog`.
 */
export const AuditLogSchema = z.object({
  id: IdSchema,
  actorUserId: IdSchema.nullable(),
  action: NonEmptyStringSchema,
  entityType: NonEmptyStringSchema,
  entityId: NonEmptyStringSchema,
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

/**
 * Query parameters for filtering and paginating audit logs.
 */
export const AuditLogQuerySchema = PaginationQuerySchema.extend({
  actorUserId: IdSchema.optional(),
  entityType: NonEmptyStringSchema.max(100).optional(),
  entityId: IdSchema.optional(),
  action: NonEmptyStringSchema.max(100).optional(),
});
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

/**
 * Query parameters for admin user listing and filtering.
 */
export const AdminUserQuerySchema = PaginationQuerySchema.extend({
  role: UserRoleSchema.optional(),
  search: NonEmptyStringSchema.max(120).optional(),
});
export type AdminUserQuery = z.infer<typeof AdminUserQuerySchema>;

/**
 * Admin user summary DTO aligned with Prisma `User`.
 */
export const AdminUserSummarySchema = z.object({
  id: IdSchema,
  clerkUserId: NonEmptyStringSchema,
  email: EmailSchema.nullable(),
  name: NonEmptyStringSchema.nullable(),
  role: UserRoleSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type AdminUserSummary = z.infer<typeof AdminUserSummarySchema>;

const countSchema = z.number().int().nonnegative();
const metricsWindowSchema = z.object({
  from: IsoDateTimeSchema,
  to: IsoDateTimeSchema,
  runLimit: countSchema,
  truncated: z.boolean(),
});

const aiFallbackCountsSchema = z.object({
  observedReports: countSchema,
  deterministicReports: countSchema.nullable(),
});

export const AdminOperationalMetricsSchema = z.object({
  window: metricsWindowSchema,
  collectionRuns: z.object({
    total: countSchema,
    byStatus: z.record(CollectionStatusSchema, countSchema),
    deadLettered: countSchema,
    retries: z.object({
      automaticScheduled: countSchema.nullable(),
      runsWithRetryTelemetry: countSchema,
      adminReplays: countSchema,
    }),
  }),
  collectionTriggerAbuse: z
    .object({ penaltiesApplied: countSchema })
    .optional(),
  aiFallback: z.object({
    feedback: aiFallbackCountsSchema,
    codeAnalysis: aiFallbackCountsSchema,
  }),
  externalFetchFailures: z.record(
    PlatformSchema,
    z.object({
      observedRuns: countSchema,
      recordedFailures: countSchema.nullable(),
    }),
  ),
});

export const AdminRecentFailedRunsSchema = z.object({
  window: metricsWindowSchema,
  runs: z.array(
    z.object({
      collectionRunId: IdSchema,
      createdAt: IsoDateTimeSchema,
      completedAt: IsoDateTimeSchema.nullable(),
      reason: CollectionFailureCodeSchema.nullable(),
      upstreamReason: CollectionUpstreamIssueSchema.shape.reason.nullable(),
    }),
  ),
});
