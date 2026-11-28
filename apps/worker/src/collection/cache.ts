import { createHash } from "node:crypto";
import type Redis from "ioredis";
import { z } from "zod";

export const digest = (...parts: string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export function accountRevision(account: {
  id: string;
  handle: string;
  updatedAt: Date;
  collectionMethod: string;
}) {
  return digest(
    account.id,
    account.handle.toLowerCase(),
    account.updatedAt.toISOString(),
    account.collectionMethod,
  );
}

const ttlSchema = z.coerce
  .number()
  .int()
  .min(0)
  .max(30 * 86_400_000);

export function cacheConfigFromEnv() {
  return {
    github: ttlSchema
      .default(1_800_000)
      .parse(process.env.COLLECTION_CACHE_GITHUB_TTL_MS),
    codeforces: ttlSchema
      .default(3_600_000)
      .parse(process.env.COLLECTION_CACHE_CODEFORCES_TTL_MS),
    leetcode: ttlSchema
      .default(3_600_000)
      .parse(process.env.COLLECTION_CACHE_LEETCODE_TTL_MS),
    repository: ttlSchema
      .default(86_400_000)
      .parse(process.env.COLLECTION_CACHE_REPOSITORY_TTL_MS),
  };
}

export type EvidenceCacheTtls = ReturnType<typeof cacheConfigFromEnv>;

const envelope = z.object({
  key: z.string(),
  storedAt: z.number().int(),
  value: z.unknown(),
});
const maxEntryBytes = 1_048_576;

/** All callers hold the candidate's execution lease. Cache keys belong to one candidate. */
export function createEvidenceCache(
  redis: Redis,
  prefix: string,
  candidateProfileId: string,
  generation: string,
  ttls: EvidenceCacheTtls,
  checkConsent: () => Promise<void>,
) {
  let unavailable = false;

  async function optional<T>(operation: () => Promise<T>) {
    if (unavailable) return;
    try {
      return await operation();
    } catch {
      unavailable = true;
    }
  }

  return {
    async remember<T>(
      kind: keyof EvidenceCacheTtls,
      identity: readonly string[],
      decode: (value: unknown) => T | undefined,
      load: () => Promise<T>,
      validateHit?: (value: T) => Promise<boolean>,
    ): Promise<T> {
      const ttl = ttls[kind];
      if (!ttl) return load();
      const key = `${prefix}:evidence:${kind}:${digest(candidateProfileId, generation, ...identity)}`;
      const raw = await optional(() => redis.get(key));
      if (raw && Buffer.byteLength(raw) <= maxEntryBytes) {
        let cached: T | undefined;
        try {
          const entry = envelope.safeParse(JSON.parse(raw)).data;
          const now = Date.now();
          if (
            entry?.key === key &&
            entry.storedAt <= now &&
            now - entry.storedAt < ttl
          )
            cached = decode(entry.value);
        } catch {
          // Treat an unreadable entry as a miss.
        }
        if (cached !== undefined) {
          await checkConsent();
          if (!validateHit || (await validateHit(cached))) return cached;
        }
      }
      const value = await load();
      const safe = decode(value);
      if (!unavailable && safe !== undefined) {
        await checkConsent();
        const serialized = JSON.stringify({
          key,
          storedAt: Date.now(),
          value: safe,
        });
        if (Buffer.byteLength(serialized) <= maxEntryBytes)
          await optional(() => redis.set(key, serialized, "PX", ttl));
      }
      return value;
    },
  };
}

export type EvidenceCache = ReturnType<typeof createEvidenceCache>;
