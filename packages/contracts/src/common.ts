import { z } from "zod";

/**
 * Reusable primitive schema for non-empty trimmed strings.
 */
export const NonEmptyStringSchema = z.string().trim().min(1);
export type NonEmptyString = z.infer<typeof NonEmptyStringSchema>;

/**
 * Strict CUID schema matching Prisma `@default(cuid())` identifiers.
 */
export const CuidSchema = z.cuid();
export type Cuid = z.infer<typeof CuidSchema>;

/**
 * General safe identifier schema accepting CUIDs and deterministic seed IDs.
 */
export const IdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid identifier format");
export type Id = z.infer<typeof IdSchema>;

/**
 * ISO 8601 datetime string schema (supports UTC 'Z' and explicit offsets).
 */
export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

/**
 * Normalized lowercase email schema.
 */
export const EmailSchema = z.string().trim().toLowerCase().pipe(z.email());
export type Email = z.infer<typeof EmailSchema>;

/**
 * Strict HTTP/HTTPS URL schema requiring a non-empty hostname.
 */
export const HttpUrlSchema = z
  .string()
  .trim()
  .refine((value) => /^https?:\/\/[^/\s?#]+/.test(value), {
    message: "Must be a valid http:// or https:// URL with a hostname",
  })
  .pipe(z.url({ protocol: /^https?$/ }))
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === "http:" || parsed.protocol === "https:") &&
          parsed.hostname.length > 0
        );
      } catch {
        return false;
      }
    },
    { message: "Must be a valid http:// or https:// URL with a hostname" },
  );
export type HttpUrl = z.infer<typeof HttpUrlSchema>;

/**
 * Standard API error codes shared across backend middleware and frontend clients.
 */
export const ApiErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "CONSENT_REQUIRED",
  "RATE_LIMITED",
  "PAYLOAD_TOO_LARGE",
  "UNSUPPORTED_MEDIA_TYPE",
  "EXTERNAL_SERVICE_ERROR",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

/**
 * Structured API error payload.
 */
export const ApiErrorDetailsSchema = z.object({
  code: ApiErrorCodeSchema,
  message: NonEmptyStringSchema,
  details: z.unknown().optional(),
  requestId: NonEmptyStringSchema.optional(),
});
export type ApiErrorDetails = z.infer<typeof ApiErrorDetailsSchema>;

/**
 * Standard API error response envelope.
 */
export const ApiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: ApiErrorDetailsSchema,
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

/**
 * Pagination query parameters with bounded defaults.
 */
export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

/**
 * Pagination metadata included in paginated API responses.
 */
export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(100),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

/**
 * Factory for standard API success response envelopes wrapping a data schema.
 */
export function ApiSuccessResponseSchema<T extends z.ZodTypeAny>(
  dataSchema: T,
) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
    meta: PaginationMetaSchema.optional(),
    requestId: NonEmptyStringSchema.optional(),
  });
}

export type ApiSuccessResponse<T> = {
  success: true;
  data: T;
  meta?: PaginationMeta;
  requestId?: string;
};

/**
 * Health and readiness endpoint schemas.
 */
export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ReadinessResponseSchema = z.object({
  status: z.enum(["ready", "unready"]),
});
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
