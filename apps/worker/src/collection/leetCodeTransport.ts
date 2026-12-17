import { z } from "zod";
import { readJson } from "../collectors/http";

const gatewayHealth = z.object({
  data: z.object({ __typename: z.string().min(1) }),
  errors: z.array(z.unknown()).max(0).optional(),
});

/** Configure only a gateway authorized by LeetCode for this GraphQL workload. */
export function authorizedLeetCodeFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  fetchHttp: typeof fetch = fetch,
): typeof fetch | undefined {
  const endpoint = env.LEETCODE_AUTHORIZED_ENDPOINT?.trim();
  const token = env.LEETCODE_AUTHORIZED_TOKEN?.trim();
  if (!endpoint && !token) return;
  const url = endpoint && URL.parse(endpoint);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !token ||
    /\s/.test(token)
  )
    throw new Error("Invalid authorized LeetCode transport configuration");

  return (_input, init) => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetchHttp(url, { ...init, headers, redirect: "error" });
  };
}

/** The authorized gateway must expose a handle-free health operation. */
export function leetCodeAvailability(transport?: typeof fetch) {
  let checkedAt = 0;
  let available = false;
  return async () => {
    if (!transport) return false;
    if (Date.now() - checkedAt < 60_000) return available;
    checkedAt = Date.now();
    try {
      const response = await transport("https://leetcode.com/graphql/", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          operationName: "DevRankTransportCheck",
          query: "query DevRankTransportCheck { __typename }",
        }),
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        available = false;
        return available;
      }
      const payload = await readJson(
        response,
        () => new Error("Invalid transport response"),
      );
      available = gatewayHealth.safeParse(payload).success;
    } catch {
      available = false;
    }
    return available;
  };
}
