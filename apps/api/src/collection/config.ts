import { z } from "zod";

const integer = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

export const collectionConfig = z
  .object({
    cooldownMs: integer(0, 86_400_000, 900_000),
    abuseMaxRejections: integer(2, 100, 5),
    abuseWindowMs: integer(1_000, 3_600_000, 60_000),
    abusePenaltyMs: integer(1_000, 3_600_000, 300_000),
    attempts: integer(1, 10, 3),
    backoffMs: integer(1, 60_000, 5_000),
    maxBackoffMs: integer(1, 3_600_000, 120_000),
    lockMs: integer(300, 300_000, 30_000),
    stalledIntervalMs: integer(100, 300_000, 15_000),
    concurrency: integer(1, 32, 2),
  })
  .refine(({ backoffMs, maxBackoffMs }) => maxBackoffMs >= backoffMs);

export type CollectionConfig = z.output<typeof collectionConfig>;

export function configFromEnv() {
  return collectionConfig.parse({
    cooldownMs: process.env.COLLECTION_COOLDOWN_MS,
    abuseMaxRejections: process.env.COLLECTION_ABUSE_MAX_REJECTIONS,
    abuseWindowMs: process.env.COLLECTION_ABUSE_WINDOW_MS,
    abusePenaltyMs: process.env.COLLECTION_ABUSE_PENALTY_MS,
    attempts: process.env.COLLECTION_ATTEMPTS,
    backoffMs: process.env.COLLECTION_BACKOFF_MS,
    maxBackoffMs: process.env.COLLECTION_MAX_BACKOFF_MS,
    lockMs: process.env.COLLECTION_LOCK_MS,
    stalledIntervalMs: process.env.COLLECTION_STALLED_INTERVAL_MS,
    concurrency: process.env.COLLECTION_CONCURRENCY,
  });
}
