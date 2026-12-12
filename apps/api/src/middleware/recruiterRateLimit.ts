import Redis from "ioredis";
import type { RequestHandler } from "express";

let client: Redis | undefined;
export const limitRecruiterWrites: RequestHandler = async (req, _res, next) => {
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
         if count > 20 then return redis.call('TTL', KEYS[1]) end
         return -1`,
        1,
        `devrank:recruiter-writes:${req.authUser!.id}`,
      ),
    );
    if (ttl >= 0)
      throw Object.assign(new Error("Too many requests. Try again shortly."), {
        status: 429,
        code: "RECRUITER_RATE_LIMIT",
        retryAt: new Date(Date.now() + ttl * 1000),
      });
    next();
  } catch (error) {
    next(error);
  }
};
