import { createHash } from "node:crypto";
import type Redis from "ioredis";
import { z } from "zod";
import type { EvidenceCacheTtls } from "@devrank/api/collection";

export {
  cacheConfigFromEnv,
  type EvidenceCacheTtls,
} from "@devrank/api/collection";

export const digest = (...parts: string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export function accountRevision(account: {
  id: string;
  handle: string;
  updatedAt: Date;
  collectionMethod: string;
  proofId?: string | null;
}) {
  return digest(
    account.id,
    account.handle.toLowerCase(),
    account.updatedAt.toISOString(),
    account.collectionMethod,
    ...(account.proofId ? [account.proofId] : []),
  );
}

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
