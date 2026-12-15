import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { DELETE, GET, PATCH } from "./route";

const { auth, apiFetch } = vi.hoisted(() => ({
  auth: vi.fn(),
  apiFetch: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("../../../../lib/api", () => ({ apiFetch }));
vi.mock("../../../../lib/auth-config", () => ({ clerkConfigured: true }));

const base = "https://devrank.test/api/notifications";
const context = (...operation: string[]) => ({
  params: Promise.resolve({ operation }),
});

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ userId: "fixture", getToken: async () => "token" });
});

it("proxies a validated inbox route with the server session and preserves throttling", async () => {
  apiFetch.mockResolvedValue(
    new Response("{}", { status: 429, headers: { "Retry-After": "40" } }),
  );
  const response = await GET(new NextRequest(base + "?limit=5"), context());
  expect(apiFetch).toHaveBeenCalledWith(
    "/api/v1/notifications?limit=5",
    "token",
    expect.objectContaining({ method: "GET" }),
  );
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("40");
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
});

it("rejects cross-origin mutations, invalid proxy paths, and missing sessions", async () => {
  expect(
    (
      await PATCH(
        new NextRequest(base + "/read-all", {
          method: "PATCH",
          headers: { origin: "https://outside.test" },
        }),
        context("read-all"),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await DELETE(
        new NextRequest(base + "/some-id", {
          method: "DELETE",
        }),
        context("../outside"),
      )
    ).status,
  ).toBe(404);
  auth.mockResolvedValue({ userId: null });
  expect((await GET(new NextRequest(base), context())).status).toBe(401);
  expect(apiFetch).not.toHaveBeenCalled();
});

it("accepts a browser same-origin mutation when the proxy rewrites the request URL", async () => {
  apiFetch.mockResolvedValue(
    Response.json({ success: true, data: { changed: 1 } }),
  );
  const response = await PATCH(
    new NextRequest("http://internal-host/api/notifications/read-all", {
      method: "PATCH",
      headers: {
        origin: "https://devrank.test",
        "sec-fetch-site": "same-origin",
      },
    }),
    context("read-all"),
  );
  expect(response.status).toBe(200);
  expect(apiFetch).toHaveBeenCalledWith(
    "/api/v1/notifications/read-all",
    "token",
    expect.objectContaining({ method: "PATCH" }),
  );
});
