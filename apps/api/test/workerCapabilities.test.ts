import Redis from "ioredis";
import { describe, expect, it } from "vitest";
import {
  announceWorkerCapabilities,
  readWorkerCapabilities,
} from "../src/collection/workerCapabilities";

describe("worker platform capabilities", () => {
  it("reports each mode and requires a live, consistently configured worker fleet for authorized collection", async () => {
    const url = process.env.REDIS_URL ?? "redis://127.0.0.1:56379";
    const control = new Redis(url);
    const stop = [];
    try {
      const defaults = await readWorkerCapabilities(url);
      expect(
        Object.entries(defaults).map(([platform, caps]) => [
          platform,
          ...Object.values(caps),
        ]),
      ).toEqual([
        ["gitlab", true, "oauth", "public_api", false],
        ["hackerrank", true, "unavailable", "unavailable", true],
        ["github", true, "provider_or_challenge", "public_api", false],
        ["codeforces", true, "challenge", "public_api", true],
        ["leetcode", true, "unavailable", "unavailable", true],
        ["codewars", true, "challenge", "unavailable", true],
        ["atcoder", true, "challenge", "unavailable", true],
        ["gfg", true, "unavailable", "unavailable", true],
        ["codechef", true, "unavailable", "unavailable", true],
      ]);
      stop.push(announceWorkerCapabilities(control, () => true));
      await expect
        .poll(async () => (await readWorkerCapabilities(url)).leetcode)
        .toMatchObject({
          automaticMetrics: "authorized_transport",
          ownership: "unavailable",
          manualFallback: true,
        });
      stop.push(announceWorkerCapabilities(control, () => false));
      await control.ping();
      expect(
        (await readWorkerCapabilities(url)).leetcode.automaticMetrics,
      ).toBe("unavailable");
    } finally {
      await Promise.all(stop.map((close) => close()));
      control.disconnect();
    }
    expect((await readWorkerCapabilities(url)).leetcode.automaticMetrics).toBe(
      "unavailable",
    );
  });
});
