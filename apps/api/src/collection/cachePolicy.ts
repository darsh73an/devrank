import { z } from "zod";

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
