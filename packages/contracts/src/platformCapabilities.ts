import { z } from "zod";
import type { Platform } from "./roles";

const capability = z.object({
  linking: z.literal(true),
  ownership: z.enum([
    "provider_or_challenge",
    "challenge",
    "oauth",
    "unavailable",
  ]),
  automaticMetrics: z.enum([
    "public_api",
    "authorized_transport",
    "unavailable",
  ]),
  manualFallback: z.boolean(),
});
export const PlatformCapabilitiesSchema = z.record(
  z.enum([
    "github",
    "codeforces",
    "leetcode",
    "codewars",
    "atcoder",
    "gfg",
    "codechef",
    "gitlab",
    "hackerrank",
  ]),
  capability,
);
export type PlatformCapabilities = z.infer<typeof PlatformCapabilitiesSchema>;

export function platformCapabilities(
  authorizedLeetCode = false,
): PlatformCapabilities {
  return {
    gitlab: {
      linking: true,
      ownership: "oauth",
      automaticMetrics: "public_api",
      manualFallback: false,
    },
    hackerrank: {
      linking: true,
      ownership: "unavailable",
      automaticMetrics: "unavailable",
      manualFallback: true,
    },
    github: {
      linking: true,
      ownership: "provider_or_challenge",
      automaticMetrics: "public_api",
      manualFallback: false,
    },
    codeforces: {
      linking: true,
      ownership: "challenge",
      automaticMetrics: "public_api",
      manualFallback: true,
    },
    leetcode: {
      linking: true,
      ownership: "unavailable",
      automaticMetrics: authorizedLeetCode
        ? "authorized_transport"
        : "unavailable",
      manualFallback: true,
    },
    codewars: {
      linking: true,
      ownership: "challenge",
      automaticMetrics: "unavailable",
      manualFallback: true,
    },
    atcoder: {
      linking: true,
      ownership: "challenge",
      automaticMetrics: "unavailable",
      manualFallback: true,
    },
    gfg: {
      linking: true,
      ownership: "unavailable",
      automaticMetrics: "unavailable",
      manualFallback: true,
    },
    codechef: {
      linking: true,
      ownership: "unavailable",
      automaticMetrics: "unavailable",
      manualFallback: true,
    },
  } satisfies Record<Platform, z.infer<typeof capability>>;
}
