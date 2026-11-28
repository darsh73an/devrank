import { randomUUID } from "node:crypto";
import type Redis from "ioredis";

const renewScript = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('PEXPIRE', KEYS[1], ARGV[2])
  end
  return 0
`;

const releaseScript = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

export class LeaseLost extends Error {
  constructor() {
    super("Candidate execution lease lost");
  }
}

export async function acquireCandidateLease(
  redis: Redis,
  key: string,
  ttl: number,
) {
  const token = randomUUID();
  if (!(await redis.set(key, token, "PX", ttl, "NX"))) return null;

  const controller = new AbortController();
  let refreshing: Promise<void> | undefined;
  async function assertActive() {
    controller.signal.throwIfAborted();
    try {
      if ((await redis.eval(renewScript, 1, key, token, ttl)) === 1) {
        controller.signal.throwIfAborted();
        return;
      }
    } catch {
      // A lease that cannot be verified can no longer authorize work.
    }
    controller.abort(new LeaseLost());
    controller.signal.throwIfAborted();
  }
  const timer = setInterval(
    () => {
      refreshing ??= assertActive()
        .catch(() => {})
        .finally(() => {
          refreshing = undefined;
        });
    },
    Math.floor(ttl / 3),
  );
  timer.unref();

  return {
    signal: controller.signal,
    assertActive,
    async release() {
      clearInterval(timer);
      await refreshing;
      // The token check protects a subsequent owner if this lease expired.
      await redis.eval(releaseScript, 1, key, token);
    },
  };
}
