import { expect, it, vi } from "vitest";
import { apiFetch } from "../../../../../lib/api";
import { GET } from "./route";

vi.mock("../../../../../lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("../../../../../lib/session", () => ({
  getSessionToken: async () => "candidate-token",
}));

const request = (query: string) =>
  new Request(
    `http://example.test/candidate/dashboard/assessment.pdf?${query}`,
  );

it("streams a private authenticated attachment and rejects upstream errors and malformed queries", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(
    new Response("%PDF-example", {
      headers: { "Content-Type": "application/pdf" },
    }),
  );
  const result = await GET(request("scoreId=abc&role=backend"));
  expect(apiFetch).toHaveBeenCalledWith(
    "/api/v1/report/assessment.pdf?scoreId=abc&role=backend",
    "candidate-token",
  );
  expect(result.headers.get("Cache-Control")).toBe("private, no-store");
  expect(result.headers.get("Content-Disposition")).toContain("attachment");
  expect(await result.text()).toBe("%PDF-example");
  vi.mocked(apiFetch).mockResolvedValueOnce(
    new Response("private error", { status: 404 }),
  );
  const missing = await GET(request("scoreId=foreign"));
  expect(missing.status).toBe(404);
  expect(await missing.text()).not.toContain("private error");
  expect((await GET(request("scoreId=../foreign"))).status).toBe(400);
});
