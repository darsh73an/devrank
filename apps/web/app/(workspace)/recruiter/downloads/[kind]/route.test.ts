import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getSessionToken } from "../../../../../lib/session";
import { GET } from "./route";

vi.mock("../../../../../lib/session", () => ({ getSessionToken: vi.fn() }));
const fetchUpstream = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchUpstream);
  vi.stubEnv("API_URL", "http://api.example.test");
  vi.mocked(getSessionToken).mockResolvedValue("fixture-session-token");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const get = (kind: string, query: string) =>
  GET(
    new Request(
      `https://devrank.example.test/recruiter/downloads/${kind}?${query}`,
    ),
    { params: Promise.resolve({ kind }) },
  );

it("proxies CSV under the signed-in session and keeps review filters and download safeguards", async () => {
  fetchUpstream.mockResolvedValue(
    new Response('"candidateReference"\r\n', {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "X-Export-Truncated": "true",
      },
    }),
  );
  const response = await get(
    "candidates",
    "jobId=job&blindReview=true&minScore=0&sort=score",
  );
  expect(fetchUpstream.mock.calls[0][0]).toEqual(
    new URL(
      "http://api.example.test/api/v1/recruiter/candidates/export.csv?jobId=job&blindReview=true&minScore=0&sort=score",
    ),
  );
  expect(
    new Headers(fetchUpstream.mock.calls[0][1]?.headers).get("Authorization"),
  ).toBe("Bearer fixture-session-token");
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("Content-Disposition")).toBe(
    'attachment; filename="candidates.csv"',
  );
  expect(response.headers.get("X-Export-Truncated")).toBe("true");
  expect(await response.text()).toBe('"candidateReference"\r\n');
});

it("binds resume downloads to one job and preserves the API's access denial", async () => {
  fetchUpstream.mockResolvedValue(
    new Response("private response", { status: 404 }),
  );
  const response = await get(
    "resume",
    "jobId=job&candidate=candidate&blindReview=true",
  );
  expect(fetchUpstream.mock.calls[0][0]).toEqual(
    new URL(
      "http://api.example.test/api/v1/recruiter/candidates/candidate/resume?jobId=job&blindReview=true",
    ),
  );
  expect(response.status).toBe(404);
  expect(response.headers.has("Content-Disposition")).toBe(false);
  expect(await response.text()).not.toContain("private response");
});

it("rejects malformed filters and unsupported downloads before any outbound request", async () => {
  expect((await get("pipeline", "jobId=../../other")).status).toBe(400);
  expect((await get("candidates", "jobId=job&minScore=101")).status).toBe(400);
  expect((await get("other", "")).status).toBe(404);
  expect(fetchUpstream).not.toHaveBeenCalled();
});
