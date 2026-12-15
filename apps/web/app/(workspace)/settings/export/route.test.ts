import { beforeEach, expect, it, vi } from "vitest";
import { auth } from "@clerk/nextjs/server";
import { apiFetch } from "../../../../lib/api";
import { GET } from "./route";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../../../lib/auth-config", () => ({ clerkConfigured: true }));
vi.mock("../../../../lib/api", () => ({ apiFetch: vi.fn() }));

const session = (userId: string | null) => {
  vi.mocked(auth).mockResolvedValue({
    userId,
    getToken: async () => "verified-token",
  } as Awaited<ReturnType<typeof auth>>);
};
beforeEach(() => vi.resetAllMocks());

it("returns a private 401 for anonymous downloads without calling the API", async () => {
  session(null);
  const response = await GET();
  expect(response.status).toBe(401);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(apiFetch).not.toHaveBeenCalled();
});

it("forwards only the authenticated export and sets fixed download headers", async () => {
  session("clerk-owner");
  vi.mocked(apiFetch).mockResolvedValue(
    Response.json(
      { version: 1 },
      { headers: { "Content-Disposition": "inline" } },
    ),
  );
  const response = await GET();
  expect(apiFetch).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/account/settings/export",
    "verified-token",
  );
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("Content-Disposition")).toContain("attachment;");
  expect(await response.json()).toEqual({ version: 1 });
});

it("preserves the retry interval and rejects unexpected download content", async () => {
  session("clerk-owner");
  vi.mocked(apiFetch).mockResolvedValueOnce(
    new Response("internal details", {
      status: 429,
      headers: { "Retry-After": "30" },
    }),
  );
  const limited = await GET();
  expect(limited.status).toBe(429);
  expect(limited.headers.get("Retry-After")).toBe("30");
  expect(await limited.text()).not.toContain("internal");
  vi.mocked(apiFetch).mockResolvedValueOnce(
    new Response("<html>wrong MIME</html>"),
  );
  const wrongType = await GET();
  expect(wrongType.status).toBe(502);
  expect(wrongType.headers.get("Content-Disposition")).toBeNull();
});
