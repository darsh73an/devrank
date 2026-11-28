import { z } from "zod";
import {
  EmailSchema,
  IdSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
  PaginationQuerySchema,
} from "./common";
import { UserRoleSchema } from "./roles";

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
