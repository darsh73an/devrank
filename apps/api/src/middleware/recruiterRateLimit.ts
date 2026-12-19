import { recordRejection, flushCounts } from "../services/operationMetrics";
import { createHash } from "node:crypto";
import Redis from "ioredis";
import type { RequestHandler } from "express";

function budget(operation: string, fallback: number) {
  const value = Number(
    process.env["LIMIT_" + operation + "_PER_MINUTE"] ?? fallback,
  );
  if (!Number.isSafeInteger(value) || value < 1)
    throw Error("Invalid limit for " + operation);
  return value;
}

let client: Redis | undefined;

export function closeRateLimiter() {
  flushCounts();
  client?.disconnect();
  client = undefined;
}

const limiter =
  (
    key: (req: Parameters<RequestHandler>[0]) => string,
    maximum: number,
    code: string,
    operation = code,
  ): RequestHandler =>
  async (req, _res, next) => {
    try {
      if (!client) {
        client = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:56379", {
          maxRetriesPerRequest: 1,
          connectTimeout: 1500,
          commandTimeout: 2000,
        });
        client.on("error", () => {});
      }
      const ttl = Number(
        await client.eval(
          `local count = redis.call('INCR', KEYS[1])
         if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
         if count > tonumber(ARGV[1]) then return redis.call('PTTL', KEYS[1]) end
         return -1`,
          1,
          key(req),
          maximum,
        ),
      );
      if (ttl >= 0) {
        recordRejection(operation);
        return next(
          Object.assign(new Error("Too many requests. Try again shortly."), {
            status: 429,
            code,
            retryAt: new Date(Date.now() + ttl),
          }),
        );
      }
      next();
    } catch {
      recordRejection(operation + "_UNAVAILABLE");
      next(Object.assign(new Error("Limiter unavailable"), { status: 503 }));
    }
  };

export const limitRecruiterWrites = limiter(
  (req) => `devrank:recruiter-writes:${req.authUser!.id}`,
  budget("RECRUITER_WRITES", 20),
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
  budget("PUBLIC_PROFILE", 120),
  "PROFESSIONAL_PROFILE_RATE_LIMIT",
  "PUBLIC_PROFILE",
);

export const limitNotificationPreferenceWrites = limiter(
  (req) => `devrank:notification-preferences:${req.authUser!.id}`,
  20,
  "ACCOUNT_SETTINGS_RATE_LIMIT",
);

export const limitPersonalDataExports = limiter(
  (req) => `devrank:personal-data-export:${req.authUser!.id}`,
  budget("PERSONAL_EXPORT", 3),
  "ACCOUNT_SETTINGS_RATE_LIMIT",
  "PERSONAL_EXPORT",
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

function account(operation: string, fallback: number) {
  return limiter(
    (req) => "devrank:" + operation + ":" + req.authUser!.id,
    budget(operation, fallback),
    "OPERATION_RATE_LIMIT",
    operation,
  );
}
export const limits = {
  discovery: account("DISCOVERY", 90),
  comparison: account("COMPARISON", 30),
  calibration: account("CALIBRATION", 12),
  mutation: account("HIRING_MUTATION", 60),
  csv: account("CSV", 10),
  platform: account("PLATFORM_WRITE", 40),
  challenge: account("CHALLENGE", 20),
  verify: account("VERIFY", 15),
  upload: account("RESUME_UPLOAD", 8),
  resume: account("RESUME_DOWNLOAD", 30),
  report: account("REPORT", 60),
  pdf: account("ASSESSMENT_PDF", 10),
  share: account("SHARE", 12),
  scorecard: limiter(
    (req) =>
      "devrank:public-scorecard:" +
      createHash("sha256")
        .update(req.ip ?? "guest")
        .digest("hex"),
    budget("PUBLIC_SCORECARD", 120),
    "OPERATION_RATE_LIMIT",
    "PUBLIC_SCORECARD",
  ),
};
