import { randomUUID } from "node:crypto";
import { platformCapabilities } from "@devrank/contracts";
import Redis from "ioredis";

const key = "devrank:collection:worker-capabilities";
const lifetime = 30_000;

export function announceWorkerCapabilities(
  redis: Redis,
  checkAvailability: () => boolean | Promise<boolean>,
) {
  const id = randomUUID();
  const manual = `manual:${id}`;
  const authorized = `authorized:${id}`;
  let stopped = false;
  function announce(available: boolean) {
    const now = Date.now();
    return redis
      .multi()
      .zremrangebyscore(key, "-inf", now)
      .zrem(key, available ? manual : authorized)
      .zadd(key, now + lifetime, available ? authorized : manual)
      .pexpire(key, lifetime)
      .exec()
      .catch(() => {});
  }
  async function refresh() {
    const available = await Promise.resolve()
      .then(checkAvailability)
      .catch(() => false);
    if (!stopped) await announce(available);
  }
  void announce(false);
  void refresh();
  const timer = setInterval(() => void refresh(), lifetime / 3);
  return async () => {
    stopped = true;
    clearInterval(timer);
    await redis.zrem(key, manual, authorized).catch(() => {});
  };
}

export async function readWorkerFleet(
  url = process.env.REDIS_URL ?? "redis://127.0.0.1:56379",
) {
  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 500,
    commandTimeout: 500,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  redis.on("error", () => {});
  try {
    await redis.connect();
    const active = await redis.zrangebyscore(key, `(${Date.now()}`, "+inf");
    return {
      online: active.length > 0,
      authorized:
        active.length > 0 &&
        active.every((member) => member.startsWith("authorized:")),
    };
  } finally {
    redis.disconnect();
  }
}

export async function readWorkerCapabilities(url?: string) {
  try {
    return platformCapabilities((await readWorkerFleet(url)).authorized);
  } catch {
    return platformCapabilities();
  }
}
