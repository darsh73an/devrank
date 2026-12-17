import { describe, expect, it, vi } from "vitest";
import {
  authorizedLeetCodeFromEnv,
  leetCodeAvailability,
} from "../src/collection/leetCodeTransport";

describe("authorized LeetCode transport", () => {
  it("is absent without opt-in and rejects incomplete or unsafe configuration", () => {
    expect(authorizedLeetCodeFromEnv({})).toBeUndefined();
    for (const endpoint of [
      "",
      "http://authorized.example.test",
      "https://user@authorized.example.test",
      "https://authorized.example.test?key=invalid",
    ])
      expect(() =>
        authorizedLeetCodeFromEnv({
          LEETCODE_AUTHORIZED_ENDPOINT: endpoint,
          LEETCODE_AUTHORIZED_TOKEN: "fixture",
        }),
      ).toThrow("Invalid authorized");
    expect(() =>
      authorizedLeetCodeFromEnv({
        LEETCODE_AUTHORIZED_ENDPOINT: "https://authorized.example.test",
      }),
    ).toThrow("Invalid authorized");
  });

  it("sends the existing request through the configured gateway only and forbids redirects", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: {} }));
    const transport = authorizedLeetCodeFromEnv(
      {
        LEETCODE_AUTHORIZED_ENDPOINT: "https://authorized.example.test/graphql",
        LEETCODE_AUTHORIZED_TOKEN: "fixture",
      },
      request,
    )!;
    await transport("https://leetcode.com/graphql/", {
      method: "POST",
      body: "fixture-query",
    });
    expect(request).toHaveBeenCalledOnce();
    const [endpoint, init] = request.mock.calls[0];
    expect(String(endpoint)).toBe("https://authorized.example.test/graphql");
    expect(init).toMatchObject({
      method: "POST",
      body: "fixture-query",
      redirect: "error",
    });
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer fixture",
    );
  });
});

it("advertises only a responsive gateway accepting the authorized handle-free operation", async () => {
  const now = vi.spyOn(Date, "now");
  try {
    const time = 100_000;
    now.mockReturnValue(time);
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ data: { __typename: "Query" } }))
      .mockResolvedValueOnce(
        Response.json({ errors: [{ message: "denied" }] }),
      );
    const available = leetCodeAvailability(request);
    await expect(available()).resolves.toBe(false);
    now.mockReturnValue(time + 60_000);
    await expect(available()).resolves.toBe(true);
    await expect(available()).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({
      operationName: "DevRankTransportCheck",
      query: "query DevRankTransportCheck { __typename }",
    });
    now.mockReturnValue(time + 120_000);
    await expect(available()).resolves.toBe(false);
  } finally {
    now.mockRestore();
  }
});
