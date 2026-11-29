import { describe, expect, it, vi } from "vitest";
import { buildFeedbackEvidence } from "../src/scoring/feedback";
import { buildFeedbackCatalog } from "../src/scoring/feedbackGrounding";
import { createOpenAIFeedback } from "../src/scoring/openAIFeedback";

const sentinel = "private-person@example.test raw README and credential";
const catalog = buildFeedbackCatalog(
  buildFeedbackEvidence({
    role: "backend",
    overallScore: 81.23,
    readiness: "Ready",
    confidenceLevel: "high",
    scoringVersion: 1,
    scoringRuleVersion: 1,
    readyThreshold: 75,
    dataTrust: {
      score: 1,
      status: "observed",
      counts: { fetched: 1, verified: 0, self_reported: 0 },
      verifiedOwnershipPlatforms: [],
    },
    missingPlatforms: [],
    platformShortfall: 0,
    repositoryShortfall: 0,
    observedPlatforms: ["github"],
    components: [
      {
        key: "apiProjects",
        status: "observed",
        rawScore: 81.23,
        effectiveWeight: 1,
        isRequired: true,
        isLowerBound: false,
        notes: sentinel,
      },
      {
        key: "databaseEvidence",
        status: "unavailable",
        rawScore: null,
        effectiveWeight: 0,
        isRequired: true,
        isLowerBound: false,
      },
    ],
    coding: [],
    repositories: [
      {
        qualityScore: 60,
        commitCount: 5,
        commitCountIsLowerBound: false,
        qualityScoreIsLowerBound: false,
        signals: ["api_routes"],
        unavailableSignals: [],
        readme: sentinel,
      },
    ],
    repositoryCoverageIncomplete: false,
    deployments: [],
    deploymentCoverageIncomplete: false,
    handle: sentinel,
  }),
);

const selection = {
  summary: "strength-apiProjects",
  strengths: ["strength-apiProjects"],
  gaps: ["gap-databaseEvidence"],
  actionPlan: ["gap-databaseEvidence"],
};

function completed(text: string, type = "output_text") {
  return Response.json({
    status: "completed",
    output: [{ type: "message", role: "assistant", content: [{ type, text }] }],
  });
}

function service(fetchResponse: typeof fetch, env?: NodeJS.ProcessEnv) {
  return createOpenAIFeedback(
    { OPENAI_API_KEY: "fixture-key", ...env },
    fetchResponse,
  )!;
}

const allowRequest = async () => {};

describe("OpenAI structured candidate feedback", () => {
  it("sends only role and bounded findings and renders the cited selections", async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(completed(JSON.stringify(selection)));
    const feedback = service(transport, {
      OPENAI_MODEL: "configured-model",
      OPENAI_MAX_OUTPUT_TOKENS: "256",
    });
    const report = await feedback.generate(catalog, allowRequest);
    expect(feedback.modelVersion).toBe(
      "openai:configured-model:prompt-v1:schema-v1",
    );
    expect(report).toMatchObject({
      summary:
        "Backend Developer assessment. The scanner detected API routes in a qualifying repository. [strength-apiProjects]",
      strengths: [expect.stringContaining("[strength-apiProjects]")],
      gaps: [expect.stringContaining("[gap-databaseEvidence]")],
      actionPlan: [
        expect.objectContaining({
          title: "Develop Database Evidence",
          description: expect.stringContaining("verify the migration"),
          priority: "high",
        }),
      ],
      groundingCitations: [
        {
          label: "[strength-apiProjects] API Projects",
          sourceType: "score_component",
          sourceId: "apiProjects",
          detail: "The scanner detected API routes in a qualifying repository.",
        },
        expect.objectContaining({
          label: "[gap-databaseEvidence] Database Evidence",
          sourceType: "score_component",
        }),
      ],
    });
    const [[url, request]] = transport.mock.calls;
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(request).toMatchObject({
      method: "POST",
      headers: { Authorization: "Bearer fixture-key" },
      redirect: "error",
    });
    const body = JSON.parse(String(request?.body));
    expect(body).toMatchObject({
      model: "configured-model",
      store: false,
      max_output_tokens: 256,
      text: {
        format: {
          type: "json_schema",
          strict: true,
          schema: {
            additionalProperties: false,
            required: ["summary", "strengths", "gaps", "actionPlan"],
          },
        },
      },
    });
    expect(JSON.parse(body.input)).toEqual(catalog);
    for (const excluded of [
      sentinel,
      "81.23",
      "Ready",
      "fixture-key",
      "overallScore",
      "commitCount",
    ])
      expect(String(request?.body)).not.toContain(excluded);
  });

  it.each([
    [
      "free-text factual claims",
      {
        ...selection,
        strengths: ["Maintains a production database [strength-apiProjects]"],
      },
    ],
    [
      "citations absent from the snapshot",
      { ...selection, actionPlan: ["gap-projectDepth"] },
    ],
    [
      "citations from the wrong category",
      { ...selection, gaps: ["strength-apiProjects"] },
    ],
    [
      "uncited summary text",
      { ...selection, summary: "The candidate is ready" },
    ],
    [
      "generated score or readiness fields",
      { ...selection, overallScore: 100, readiness: "Ready" },
    ],
  ])("rejects %s", async (_reason, result) => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(completed(JSON.stringify(result)));
    expect(
      await service(transport).generate(catalog, allowRequest),
    ).toBeUndefined();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["malformed HTTP JSON", () => new Response("{bad")],
    ["malformed structured JSON", () => completed("{bad")],
    ["refusal", () => completed("refused", "refusal")],
    ["truncation", () => Response.json({ status: "incomplete", output: [] })],
  ] as const)("rejects %s without retrying", async (_reason, response) => {
    const transport = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => response());
    expect(
      await service(transport).generate(catalog, allowRequest),
    ).toBeUndefined();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("requires a key and defaults to a pinned model", () => {
    expect(createOpenAIFeedback({ OPENAI_API_KEY: "  " })).toBeUndefined();
    expect(service(vi.fn<typeof fetch>()).modelVersion).toBe(
      "openai:gpt-5.4-mini-2026-03-17:prompt-v1:schema-v1",
    );
  });

  it("retries a rate limit and rechecks access before sending the next request", async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": "1" } }),
      )
      .mockResolvedValueOnce(completed(JSON.stringify(selection)));
    const check = vi.fn(allowRequest);
    expect(await service(transport).generate(catalog, check)).toBeDefined();
    expect(transport).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("falls back promptly when the provider requests a wait beyond the retry budget", async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
      );
    expect(
      await service(transport).generate(catalog, allowRequest),
    ).toBeUndefined();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("aborts a timed out request and limits the retry count", async () => {
    const transport = vi.fn<typeof fetch>(async (_url, request) => {
      await new Promise<void>((_resolve, reject) => {
        request?.signal?.addEventListener(
          "abort",
          () => reject(request.signal?.reason),
          { once: true },
        );
      });
      throw new Error("unreachable");
    });
    expect(
      await service(transport, {
        OPENAI_TIMEOUT_MS: "10",
        OPENAI_MAX_RETRIES: "1",
      }).generate(catalog, allowRequest),
    ).toBeUndefined();
    expect(transport).toHaveBeenCalledTimes(2);
    expect(
      transport.mock.calls.every(([, request]) => request?.signal?.aborted),
    ).toBe(true);
  });
});
