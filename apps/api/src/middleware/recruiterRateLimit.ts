import { createHash } from "node:crypto";
import Redis from "ioredis";
import type { RequestHandler } from "express";

let client: Redis | undefined;

export function closeRateLimiter() {
  client?.disconnect();
  client = undefined;
}

const limiter =
  (
    key: (req: Parameters<RequestHandler>[0]) => string,
    maximum: number,
    code: string,
  ): RequestHandler =>
  async (req, _res, next) => {
    try {
      if (!client) {
        client = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:56379", {
          maxRetriesPerRequest: 1,
          commandTimeout: 2000,
        });
        client.on("error", () => {});
      }
      const ttl = Number(
        await client.eval(
          `local count = redis.call('INCR', KEYS[1])
         if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
         if count > tonumber(ARGV[1]) then return redis.call('TTL', KEYS[1]) end
         return -1`,
          1,
          key(req),
          maximum,
        ),
      );
      if (ttl >= 0)
        throw Object.assign(
          new Error("Too many requests. Try again shortly."),
          {
            status: 429,
            code,
            retryAt: new Date(Date.now() + ttl * 1000),
          },
        );
      next();
    } catch (error) {
      next(error);
    }
  };

export const limitRecruiterWrites = limiter(
  (req) => `devrank:recruiter-writes:${req.authUser!.id}`,
  20,
  "RECRUITER_RATE_LIMIT",
);
export const limitSupportWrites = limiter(
  (req) =>
    "devrank:support:" +
    createHash("sha256")
      .update(req.authUser?.id ?? req.ip ?? "guest")
      .digest("hex"),
  6,
  "SUPPORT_RATE_LIMIT",
);

export const limitProfessionalProfileWrites = limiter(
  (req) => `devrank:professional-profile-writes:${req.authUser!.id}`,
  60,
  "PROFESSIONAL_PROFILE_RATE_LIMIT",
);

export const limitPublicProfessionalProfiles = limiter(
  (req) =>
    "devrank:public-professional-profile:" +
    createHash("sha256")
      .update(req.ip ?? "guest")
      .digest("hex"),
  120,
  "PROFESSIONAL_PROFILE_RATE_LIMIT",
);

export const limitNotificationPreferenceWrites = limiter(
  (req) => `devrank:notification-preferences:${req.authUser!.id}`,
  20,
  "ACCOUNT_SETTINGS_RATE_LIMIT",
);

export const limitPersonalDataExports = limiter(
  (req) => `devrank:personal-data-export:${req.authUser!.id}`,
  3,
  "ACCOUNT_SETTINGS_RATE_LIMIT",
);

export const limitNotificationReads = limiter(
  (req) => `devrank:notification-reads:${req.authUser!.id}`,
  90,
  "NOTIFICATION_RATE_LIMIT",
);
export const limitNotificationWrites = limiter(
  (req) => `devrank:notification-writes:${req.authUser!.id}`,
  30,
  "NOTIFICATION_RATE_LIMIT",
);
