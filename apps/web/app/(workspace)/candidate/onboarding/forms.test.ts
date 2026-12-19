import { expect, it } from "vitest";
import { ManualPlatformStatsSchema } from "@devrank/contracts";
import { manualInput } from "./forms";

it.each([
  [120, 80, 11, false],
  [120, 80, 17, true],
  [120, 80, undefined, true],
  [218, undefined, undefined, false],
  [0, 0, 0, false],
] as const)(
  "checks LeetCode counts %s / %s / %s",
  (easySolved, mediumSolved, hardSolved, valid) => {
    const stats = { problemsSolved: 217, easySolved, mediumSolved, hardSolved };
    const form = new FormData();
    for (const [key, value] of Object.entries(stats))
      if (value !== undefined) form.set(key, String(value));
    expect(manualInput(form, "leetcode").success).toBe(valid);
    expect(manualInput(form, "gfg").success).toBe(true);
    expect(ManualPlatformStatsSchema.safeParse(stats).success).toBe(true);
  },
);
