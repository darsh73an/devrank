import { it, expect } from "vitest";
import { checkBurst } from "../scripts/burstPolicy";
it("accepts only active conflicts and the persisted penalty, including retry guidance", () => {
  const penalty = new Date(Date.now() + 300000);
  const conflict = {
    status: 409,
    retry: null,
    body: {
      error: {
        code: "CONFLICT",
        message:
          "A collection run is already in progress. Check collection status and retry after it finishes.",
      },
    },
  };
  const limited = {
    status: 429,
    retry: "300",
    body: {
      error: {
        code: "RATE_LIMITED",
        message:
          "Too many collection attempts. Wait until the retry time and check collection status before trying again.",
        details: { retryAt: penalty.toISOString() },
      },
    },
  };
  const responses = [
    { status: 202, retry: null, body: { data: { id: "run" } } },
    ...Array(4).fill(conflict),
    ...Array(95).fill(limited),
  ];
  checkBurst(responses, "run", 5, penalty, 300000);
  for (const bad of [
    conflict,
    { ...limited, status: 500 },
    { ...limited, retry: null },
    {
      ...limited,
      body: {
        error: {
          ...limited.body.error,
          message: "Collection cooldown is active",
        },
      },
    },
  ]) {
    expect(() =>
      checkBurst([...responses.slice(0, 99), bad], "run", 5, penalty, 300000),
    ).toThrow();
  }
  expect(() => checkBurst(responses, "run", 5, new Date(0), 300000)).toThrow();
});
