import { afterEach, expect, it, vi } from "vitest";
import { visitorHeaders } from "./visitor-headers";
const incoming = vi.hoisted(() => new Headers());
vi.mock("next/headers", () => ({ headers: async () => incoming }));
afterEach(() => vi.unstubAllEnvs());
it("forwards only one ingress-replaced address after explicit opt-in", async () => {
  incoming.set("X-Forwarded-For", "203.0.113.1");
  incoming.set("x-devrank-client-ip", "192.0.2.1");
  vi.stubEnv("TRUST_EDGE_CLIENT_IP", "");
  expect(await visitorHeaders()).toEqual({});
  vi.stubEnv("TRUST_EDGE_CLIENT_IP", "1");
  expect(await visitorHeaders()).toEqual({ "X-Forwarded-For": "192.0.2.1" });
  for (const bad of ["a", "::1%lo", "192.0.2.1, 192.0.2.2"]) {
    incoming.set("x-devrank-client-ip", bad);
    expect(await visitorHeaders()).toEqual({});
  }
});

it("passes the sanitized visitor to both public page fetches without credentials", async () => {
  vi.stubEnv("TRUST_EDGE_CLIENT_IP", "1");
  const fetch = vi
    .fn()
    .mockImplementation(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  try {
    const { default: profile } =
      await import("../app/profiles/[publicId]/page");
    const { default: card } = await import("../app/scorecards/[token]/page");
    for (const ip of ["192.0.2.5", "192.0.2.6"]) {
      incoming.set("x-devrank-client-ip", ip);
      incoming.set("x-forwarded-for", "192.0.2.99");
      await profile({
        params: Promise.resolve({
          publicId: "7ae65908-2999-4ac4-b6ca-cdb4ba286cef",
        }),
      });
      await card({ params: Promise.resolve({ token: "a".repeat(43) }) });
      for (const [, init] of fetch.mock.calls.slice(-2)) {
        expect(init.headers.get("X-Forwarded-For")).toBe(ip);
        expect(init.headers.has("Authorization")).toBe(false);
      }
    }
    expect(fetch).toHaveBeenCalledTimes(4);
  } finally {
    vi.unstubAllGlobals();
  }
});
