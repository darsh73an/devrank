import { randomUUID } from "node:crypto";
import { createServer, connect, type AddressInfo } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import Redis from "ioredis";
import request from "supertest";
import { afterEach, it, expect, vi } from "vitest";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";

const url = process.env.REDIS_URL ?? "redis://127.0.0.1:56379";
async function fixture(trusted = false, peer?: string) {
  vi.stubEnv("LIMIT_PUBLIC_SCORECARD_PER_MINUTE", "2");
  vi.stubEnv("LIMIT_PUBLIC_PROFILE_PER_MINUTE", "2");
  vi.stubEnv("LIMIT_CSV_PER_MINUTE", "2");
  const { limits, limitPublicProfessionalProfiles } =
    await import("../src/middleware/recruiterRateLimit");
  const app = express();
  if (trusted) app.set("trust proxy", ["127.0.0.1"]);
  if (peer)
    app.use((req, _res, next) => {
      Object.defineProperty(req.socket, "remoteAddress", {
        value: peer,
        configurable: true,
      });
      next();
    });
  app.use(requestId);
  app.get("/card", limits.scorecard);
  app.get("/profile", limitPublicProfessionalProfiles);
  app.get(
    "/csv/:id",
    (req, _res, next) => {
      req.authUser = {
        id: req.params.id,
        clerkUserId: "test",
        name: null,
        email: null,
        role: "recruiter",
        onboardingComplete: true,
      };
      next();
    },
    limits.csv,
  );
  app.use((_req, res) => res.sendStatus(204));
  app.use(errorHandler);
  return request(app);
}
afterEach(async () => {
  (await import("../src/middleware/recruiterRateLimit")).closeRateLimiter();
  vi.unstubAllEnvs();
  vi.resetModules();
});
it("isolates account windows and allows a new request after Redis expiry", async () => {
  const api = await fixture();
  const id = randomUUID();
  const run = () => api.get("/csv/" + id);
  await run().expect(204);
  await run().expect(204);
  const limited = await run()
    .expect(429)
    .expect("Retry-After", /^[1-9]\d?$/);
  expect(limited.body.error.code).toBe("RATE_LIMITED");
  expect(Date.parse(limited.body.error.details.retryAt)).toBeGreaterThan(
    Date.now(),
  );
  await api.get("/csv/" + randomUUID()).expect(204);
  const redis = new Redis(url);
  try {
    expect(await redis.pexpire("devrank:CSV:" + id, 20)).toBe(1);
    await delay(35);
    await run().expect(204);
  } finally {
    redis.disconnect();
  }
});
it("isolates both public operations and visitors behind the trusted web server", async () => {
  const api = await fixture(true);
  for (const path of ["/card", "/profile"]) {
    const visit = (ip: string) => api.get(path).set("X-Forwarded-For", ip);
    const ip = "2001:db8:" + randomUUID().slice(0, 4) + "::1";
    await visit(ip).expect(204);
    await visit(ip).expect(204);
    await visit(ip).expect(429);
    await visit(ip + "2").expect(204);
  }
});
it("ignores direct spoofed forwarding headers", async () => {
  const api = await fixture(
    false,
    "2001:db8:" + randomUUID().slice(0, 4) + "::2",
  );
  for (let i = 1; i <= 3; i++)
    await api
      .get("/card")
      .set("X-Forwarded-For", "192.0.2." + i)
      .expect(i === 3 ? 429 : 204);
});
it("fails closed during a Redis outage and reconnects without a process restart", async () => {
  const target = new URL(url);
  let online = false;
  const server = createServer((socket) => {
    if (!online) return socket.destroy();
    const remote = connect(Number(target.port || 6379), target.hostname);
    remote.on("error", () => socket.destroy());
    socket.on("error", () => remote.destroy());
    socket.on("close", () => remote.destroy());
    socket.pipe(remote).pipe(socket);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    vi.stubEnv(
      "REDIS_URL",
      "redis://127.0.0.1:" +
        (server.address() as AddressInfo).port +
        target.pathname,
    );
    const api = await fixture();
    const path = "/csv/" + randomUUID();
    await api.get(path).expect(503).expect("Retry-After", "5");
    online = true;
    await api.get(path).expect(204);
  } finally {
    server.close();
  }
});
