import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchMe, acceptInvitation } from "./api";

const request = vi.fn<typeof fetch>();

beforeEach(() => {
  request.mockReset();
  vi.stubGlobal("fetch", request);
  vi.stubEnv("API_URL", "http://api.example.test:4000");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("posts invitation acceptance to the protected API and preserves invitation feedback", async () => {
  const message = "Invitation email does not match";
  request.mockResolvedValue(
    Response.json(
      { success: false, error: { code: "FORBIDDEN", message } },
      { status: 403 },
    ),
  );
  const input = {
    token: "test-invitation",
  } as const;

  await expect(acceptInvitation("session-token", input)).rejects.toMatchObject({
    status: 403,
    message,
  });
  expect(request).toHaveBeenCalledWith(
    new URL("http://api.example.test:4000/api/v1/auth/invitations/accept"),
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify(input),
      cache: "no-store",
      redirect: "error",
    }),
  );
  const sent = new Headers(request.mock.calls[0][1]?.headers);
  expect(sent.get("Authorization")).toBe("Bearer session-token");
  expect(sent.get("Content-Type")).toBe("application/json");
});

it("rejects a malformed successful response before it can drive authorization", async () => {
  request.mockResolvedValue(
    Response.json({ success: true, data: { role: "admin" } }),
  );
  await expect(fetchMe("session-token")).rejects.toThrow(
    "could not load your account",
  );
  expect(request).toHaveBeenCalledWith(
    new URL("http://api.example.test:4000/api/v1/auth/me"),
    expect.objectContaining({ method: "GET", cache: "no-store" }),
  );
});

it("returns the evaluation cooldown time and safe upstream verification errors", async () => {
  const { requestApi } = await import("./api");
  const retryAt = "2026-11-29T12:30:00.000Z";
  request
    .mockResolvedValueOnce(
      Response.json(
        {
          success: false,
          error: {
            code: "RATE_LIMITED",
            message: "Collection cooldown is active",
            details: { retryAt },
          },
        },
        { status: 429 },
      ),
    )
    .mockResolvedValueOnce(
      Response.json(
        {
          success: false,
          error: {
            code: "EXTERNAL_SERVICE_ERROR",
            message:
              "DevRank could not read public data from LeetCode. Try again shortly.",
            details: { reason: "upstream_unavailable" },
          },
        },
        { status: 502 },
      ),
    );
  const schema = { safeParse: () => ({ success: false as const }) };
  await expect(
    requestApi(
      "/api/v1/candidate/collect",
      "session-token",
      schema,
      "POST",
      {},
    ),
  ).rejects.toMatchObject({ status: 429, retryAt });
  await expect(
    requestApi(
      "/api/v1/candidate/platforms/leetcode/verify",
      "session-token",
      schema,
      "POST",
      {},
    ),
  ).rejects.toMatchObject({
    status: 502,
    message:
      "DevRank could not read public data from LeetCode. Try again shortly.",
    platformReason: "upstream_unavailable",
  });
});

it("hides unclassified upstream error messages", async () => {
  const { requestApi } = await import("./api");
  request.mockResolvedValue(
    Response.json(
      {
        success: false,
        error: { code: "EXTERNAL_SERVICE_ERROR", message: "Provider details" },
      },
      { status: 502 },
    ),
  );
  await expect(
    requestApi("/api/v1/candidate/platforms/github/verify", "session-token", {
      safeParse: () => ({ success: false }),
    }),
  ).rejects.toMatchObject({
    status: 502,
    message: "DevRank could not complete your request. Try again.",
  });
});

it("sends PDF bytes to the authenticated API without exposing the original filename", async () => {
  const { requestApi } = await import("./api");
  const { ApiSuccessResponseSchema, ResumeUploadSchema } =
    await import("@devrank/contracts");
  const file = new File(["%PDF-1.7"], "Private Candidate.pdf", {
    type: "application/pdf",
  });
  const data = {
    id: "resume",
    uploadedAt: "2026-11-29T12:00:00.000Z",
    sizeBytes: file.size,
  };
  request.mockResolvedValue(Response.json({ success: true, data }));
  await expect(
    requestApi(
      "/api/v1/candidate/resume",
      "session-token",
      ApiSuccessResponseSchema(ResumeUploadSchema),
      "POST",
      file,
    ),
  ).resolves.toEqual(data);
  expect(request.mock.calls[0][1]?.body).toBe(file);
  const headers = new Headers(request.mock.calls[0][1]?.headers);
  expect(headers.get("Authorization")).toBe("Bearer session-token");
  expect(headers.get("Content-Type")).toBe("application/pdf");
  expect(headers.has("X-Resume-Filename")).toBe(false);
});
