import { setTimeout as delay } from "node:timers/promises";
import type Redis from "ioredis";
import { CodingRequestError } from "../collectors/coding";
import { GithubRequestError } from "../collectors/github";
import { platformRetryAfter } from "../collectors/http";

export type AutoPlatform = "gitlab" | "github" | "codeforces" | "leetcode";

const extendWindow = `
  if redis.call('PTTL', KEYS[1]) < tonumber(ARGV[1]) then
    redis.call('SET', KEYS[1], 'limited', 'PX', ARGV[1])
  end
`;

export function createCollectionTransport(
  redis: Redis,
  prefix: string,
  beforeRequest: () => Promise<void>,
  signal: AbortSignal,
) {
  const key = (platform: AutoPlatform) => `${prefix}:rate:${platform}`;
  const wait = (ms: number) => delay(ms, undefined, { signal });
  async function rememberLimit(platform: AutoPlatform, retryAt: number) {
    const duration = Math.ceil(retryAt - Date.now());
    if (duration > 0)
      await redis.eval(extendWindow, 1, key(platform), duration);
  }

  function wrap(
    platform: AutoPlatform,
    fetchHttp: typeof fetch = fetch,
  ): typeof fetch {
    return async (url, init) => {
      const requestSignal = init?.signal
        ? AbortSignal.any([signal, init.signal])
        : signal;
      requestSignal.throwIfAborted();
      await beforeRequest();
      const limited = async () => {
        const ttl = await redis.pttl(key(platform));
        if (ttl <= 0) return;
        const retryAt = new Date(Date.now() + ttl);
        throw platform === "github" || platform === "gitlab"
          ? new GithubRequestError(429, "rate_limited", retryAt)
          : new CodingRequestError("rate_limited", 429, retryAt);
      };
      await limited();
      if (platform === "codeforces") {
        const paceKey = `${prefix}:pace:codeforces`;
        while (!(await redis.set(paceKey, "1", "PX", 2_000, "NX"))) {
          const ttl = await redis.pttl(paceKey);
          await delay(Math.max(25, ttl), undefined, { signal: requestSignal });
          await beforeRequest();
          await limited();
        }
        await beforeRequest();
        await limited();
      }

      requestSignal.throwIfAborted();
      const response = await fetchHttp(url, { ...init, signal: requestSignal });
      try {
        await rememberLimit(
          platform,
          platformRetryAfter(response, Date.now(), platform === "github"),
        );
      } catch (error) {
        void response.body?.cancel().catch(() => {});
        throw error;
      }
      return response;
    };
  }
  return { wrap, wait, rememberLimit };
}
