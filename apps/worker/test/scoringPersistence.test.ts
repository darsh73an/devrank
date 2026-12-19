import { randomUUID } from "node:crypto";
import type { DeveloperRole } from "@devrank/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { seedDatabase } from "../../api/prisma/seed";
import { pool, prisma } from "../../api/src/db";
import { createOpenAIFeedback } from "../src/scoring/openAIFeedback";
import {
  getCandidateFeedback,
  scoreCollectionRun,
} from "../src/scoring/persistence";

const createdUsers: string[] = [];
const projectSignals = {
  signals: [
    "frontend_framework",
    "api_routes",
    "database_schema",
    "database_migrations",
    "unit_tests",
    "integration_tests",
    "ci_cd",
    "dockerfile",
    "compose",
  ],
  scanStatus: "complete",
};

beforeAll(async () => seedDatabase(prisma));

afterAll(async () => {
  try {
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
});

async function candidate(targetRole: DeveloperRole, granted = true) {
  const user = await prisma.user.create({
    data: {
      clerkUserId: `day17-${randomUUID()}`,
      candidateProfile: {
        create: {
          targetRole,
          consents: {
            create: { purpose: "data_collection", granted, policyVersion: "1" },
          },
          platformAccounts: {
            create: {
              platform: "leetcode",
              collectionMethod: "manual_entry",
              handle: "candidate",
              manualStats: { problemsSolved: 300, contestsParticipated: 20 },
            },
          },
        },
      },
    },
    include: { candidateProfile: true },
  });
  createdUsers.push(user.id);
  return user.candidateProfile!;
}

async function run(candidateProfileId: string, qualityScore = 80) {
  const { id: collectionRunId } = await prisma.collectionRun.create({
    data: { candidateProfileId, status: "scoring" },
  });
  const scope = { candidateProfileId, collectionRunId };
  const repositories = await Promise.all(
    ["a", "b"].map((letter) =>
      prisma.repositoryEvidence.create({
        data: {
          ...scope,
          repoFullName: `candidate/project-${letter}`,
          repoUrl: `https://github.com/candidate/project-${letter}`,
          description: "Raw untrusted repository description",
          commitCount: 100,
          detectedSignals: {
            ...projectSignals,
            provenance: {
              treeSha: letter.repeat(40),
              readmeContent: "Raw malicious README",
            },
          },
          qualityScore,
        },
      }),
    ),
  );
  const deployment = await prisma.deploymentVerification.create({
    data: {
      ...scope,
      url: "https://candidate.example.test/",
      httpStatus: 200,
      isReachable: true,
      hasSsl: true,
    },
  });
  return { ...scope, repositories, deployment };
}

describe("PostgreSQL scoring snapshots", () => {
  it.each([
    ["sde", 84],
    ["frontend", 77.5],
    ["backend", 91],
    ["full_stack", 87.5],
  ] as const)(
    "loads active %s rule and persists a grounded score",
    async (role, overallScore) => {
      const { id } = await candidate(role);
      const source = await run(id);
      const rule = await prisma.roleScoringRule.findUniqueOrThrow({
        where: { role },
      });
      const score = await scoreCollectionRun(
        prisma,
        id,
        source.collectionRunId,
      );
      const manual = await prisma.platformAccount.findFirstOrThrow({
        where: { candidateProfileId: id },
      });
      expect(score).toMatchObject({
        role,
        overallScore,
        confidenceLevel: "medium",
        dataTrustScore: 2 / 3,
        isInsufficientData: false,
        evidenceSummary: {
          readiness: "Ready",
          scoringRuleId: rule.id,
          scoringRuleVersion: rule.version,
          scoringVersion: 2,
          provenance: {
            coding: [
              {
                platform: "leetcode",
                accountId: manual.id,
                source: "self_reported",
              },
            ],
            repositoryEvidenceIds: source.repositories.map(
              (record) => record.id,
            ),
            deploymentVerificationIds: [source.deployment.id],
          },
          difference: null,
        },
      });
      expect(
        Object.fromEntries(
          score.componentBreakdown.map(({ key, weight }) => [key, weight]),
        ),
      ).toEqual(rule.weights);
      expect(
        JSON.stringify(score.evidenceSummary.feedbackEvidence),
      ).not.toContain("Raw");
    },
  );

  it("keeps a stored version 1 score on retry and applies the repository minimum to version 2", async () => {
    const { id } = await candidate("full_stack");
    const prior = await run(id);
    const stored = await scoreCollectionRun(prisma, id, prior.collectionRunId);
    await prisma.candidateScore.update({
      where: { id: stored.id },
      data: {
        evidenceSummary: { ...stored.evidenceSummary, scoringVersion: 1 },
      },
    });
    const current = await run(id);
    await prisma.repositoryEvidence.update({
      where: { id: current.repositories[0].id },
      data: {
        qualityScore: 0,
        detectedSignals: {
          signals: [],
          scanStatus: "complete",
          provenance: { treeSha: "a".repeat(40) },
          qualityFlags: [
            {
              kind: "trivial_implementation",
              files: [{ path: "main.ts", blobSha: "c".repeat(40) }],
            },
          ],
        },
      },
    });
    const score = await scoreCollectionRun(prisma, id, current.collectionRunId);
    expect(score).toMatchObject({
      isInsufficientData: true,
      evidenceSummary: {
        scoringVersion: 2,
        difference: null,
        provenance: {
          repositoryEvidenceIds: current.repositories.map(({ id }) => id),
        },
        feedbackEvidence: { repositoryShortfall: 1 },
      },
    });
    expect(await scoreCollectionRun(prisma, id, prior.collectionRunId)).toEqual(
      {
        ...stored,
        evidenceSummary: { ...stored.evidenceSummary, scoringVersion: 1 },
      },
    );
  });

  it("keeps one immutable snapshot per run across concurrent and later retries", async () => {
    const { id } = await candidate("sde");
    const first = await run(id);
    const [score, retry] = await Promise.all([
      scoreCollectionRun(prisma, id, first.collectionRunId),
      scoreCollectionRun(prisma, id, first.collectionRunId),
    ]);
    expect(retry).toEqual(score);
    await prisma.repositoryEvidence.updateMany({
      where: { collectionRunId: first.collectionRunId },
      data: { qualityScore: 10 },
    });
    await prisma.candidateProfile.update({
      where: { id },
      data: { targetRole: "frontend" },
    });
    expect(await scoreCollectionRun(prisma, id, first.collectionRunId)).toEqual(
      score,
    );
    expect(
      await prisma.candidateScore.count({
        where: { collectionRunId: first.collectionRunId },
      }),
    ).toBe(1);
  });

  it("stores differences against the newest compatible snapshot and skips insufficient runs", async () => {
    const { id } = await candidate("sde");
    const first = await run(id);
    const prior = await scoreCollectionRun(prisma, id, first.collectionRunId);
    await prisma.collectionRun.update({
      where: { id: first.collectionRunId },
      data: { status: "done" },
    });
    const empty = await prisma.collectionRun.create({
      data: { candidateProfileId: id },
    });
    const insufficient = await scoreCollectionRun(prisma, id, empty.id);
    expect(insufficient).toMatchObject({
      isInsufficientData: true,
      evidenceSummary: { difference: null },
    });
    expect(
      await getCandidateFeedback(prisma, id, insufficient.id),
    ).toMatchObject({
      summary: expect.stringContaining("Insufficient Data"),
      actionPlan: expect.arrayContaining([
        expect.objectContaining({ title: "Collect baseline evidence" }),
      ]),
    });
    // Three pages of tied malformed snapshots with matching version metadata.
    const stored = await prisma.candidateScore.findUniqueOrThrow({
      where: { id: prior.id },
    });
    const scoredAt = new Date(stored.scoredAt.getTime() + 100);
    await prisma.candidateScore.createMany({
      data: Array.from({ length: 48 }, () => ({
        ...stored,
        id: randomUUID(),
        scoredAt,
        componentBreakdown: { invalid: true },
        evidenceSummary: stored.evidenceSummary!,
      })),
    });
    const second = await run(id, 60);
    const current = await scoreCollectionRun(
      prisma,
      id,
      second.collectionRunId,
    );
    expect(current.evidenceSummary.difference).toMatchObject({
      priorScoreId: prior.id,
      currentScoreId: current.id,
      overallScoreDelta: -5,
      components: expect.arrayContaining([
        expect.objectContaining({
          key: "projectDepth",
          rawScoreDelta: -20,
          weightedScoreDelta: -5,
        }),
      ]),
    });
  });

  it("rejects foreign runs and filters foreign evidence rows and feedback", async () => {
    const { id } = await candidate("full_stack");
    const { id: otherId } = await candidate("full_stack");
    const own = await run(id);
    const foreign = await run(otherId);
    await expect(
      scoreCollectionRun(prisma, id, foreign.collectionRunId),
    ).rejects.toThrow("not found for candidate");

    await prisma.repositoryEvidence.update({
      where: { id: own.repositories[0].id },
      data: { candidateProfileId: otherId },
    });
    const current = await scoreCollectionRun(prisma, id, own.collectionRunId);
    expect(current).toMatchObject({
      isInsufficientData: true,
      evidenceSummary: {
        repositoriesAnalyzed: 1,
        provenance: { repositoryEvidenceIds: [own.repositories[1].id] },
      },
    });
    await expect(
      getCandidateFeedback(prisma, otherId, current.id),
    ).rejects.toThrow("not found for candidate");
  });

  it("requires active data collection consent", async () => {
    const { id } = await candidate("sde", false);
    const input = await run(id);
    await expect(
      scoreCollectionRun(prisma, id, input.collectionRunId),
    ).rejects.toThrow("consent is required");
    expect(
      await prisma.candidateScore.count({ where: { candidateProfileId: id } }),
    ).toBe(0);
  });
});

describe("PostgreSQL feedback cache", () => {
  it("reuses cached fallback across equivalent runs and isolates candidates", async () => {
    const { id } = await candidate("frontend");
    const first = await run(id);
    const previous = await scoreCollectionRun(
      prisma,
      id,
      first.collectionRunId,
    );
    const report = await getCandidateFeedback(prisma, id, previous.id);
    expect(report.modelVersion).toBe("deterministic-v1");
    expect(await getCandidateFeedback(prisma, id, previous.id)).toEqual(report);

    await prisma.feedbackReport.update({
      where: { id: report.id },
      data: { summary: "Cached feedback fixture" },
    });
    const second = await run(id);
    const current = await scoreCollectionRun(
      prisma,
      id,
      second.collectionRunId,
    );
    expect(current.evidenceSummary.feedbackKey).toBe(
      previous.evidenceSummary.feedbackKey,
    );
    expect(await getCandidateFeedback(prisma, id, current.id)).toMatchObject({
      candidateScoreId: current.id,
      summary: "Cached feedback fixture",
    });

    const { id: otherId } = await candidate("frontend");
    const otherRun = await run(otherId);
    const other = await scoreCollectionRun(
      prisma,
      otherId,
      otherRun.collectionRunId,
    );
    expect(other.evidenceSummary.feedbackKey).not.toBe(
      current.evidenceSummary.feedbackKey,
    );
    expect(
      (await getCandidateFeedback(prisma, otherId, other.id)).summary,
    ).toBe(report.summary);
  });

  it("regenerates feedback when the prior cache entry fails validation", async () => {
    const { id } = await candidate("backend");
    const first = await run(id);
    const previous = await scoreCollectionRun(
      prisma,
      id,
      first.collectionRunId,
    );
    const report = await getCandidateFeedback(prisma, id, previous.id);
    await prisma.feedbackReport.update({
      where: { id: report.id },
      data: { actionPlan: { invalid: true } },
    });
    const next = await run(id);
    const current = await scoreCollectionRun(prisma, id, next.collectionRunId);
    expect(current.evidenceSummary.feedbackKey).toBe(
      previous.evidenceSummary.feedbackKey,
    );
    expect(await getCandidateFeedback(prisma, id, current.id)).toMatchObject({
      summary: report.summary,
      actionPlan: report.actionPlan,
      modelVersion: report.modelVersion,
    });
  });

  it("loads updated settings for new runs and invalidates feedback and differences on rule changes", async () => {
    const role = "sde";
    const { id } = await candidate(role);
    const first = await run(id);
    const previous = await scoreCollectionRun(
      prisma,
      id,
      first.collectionRunId,
    );
    const report = await getCandidateFeedback(prisma, id, previous.id);
    await prisma.feedbackReport.update({
      where: { id: report.id },
      data: { summary: "Old rule feedback" },
    });

    const where = { role } as const;
    const original = await prisma.roleScoringRule.findUniqueOrThrow({ where });
    try {
      await prisma.roleScoringRule.update({
        where,
        data: { version: original.version + 1 },
      });
      const second = await run(id);
      const versioned = await scoreCollectionRun(
        prisma,
        id,
        second.collectionRunId,
      );
      expect(versioned.overallScore).toBe(previous.overallScore);
      expect(versioned.evidenceSummary).toMatchObject({
        scoringRuleVersion: original.version + 1,
        difference: null,
      });
      expect(versioned.evidenceSummary.feedbackKey).not.toBe(
        previous.evidenceSummary.feedbackKey,
      );
      expect(
        (await getCandidateFeedback(prisma, id, versioned.id)).summary,
      ).toBe(report.summary);

      await prisma.roleScoringRule.update({
        where,
        data: {
          weights: {
            projectDepth: 1,
            codingProfile: 0,
            githubActivity: 0,
            testingAndDocker: 0,
          },
        },
      });
      const third = await run(id);
      const current = await scoreCollectionRun(
        prisma,
        id,
        third.collectionRunId,
      );
      expect(current.overallScore).toBe(80);
      expect(current.evidenceSummary.feedbackKey).not.toBe(
        versioned.evidenceSummary.feedbackKey,
      );
      expect(current.evidenceSummary.difference).toBeNull();

      await prisma.roleScoringRule.update({ where, data: { isActive: false } });
      const inactive = await run(id);
      await expect(
        scoreCollectionRun(prisma, id, inactive.collectionRunId),
      ).rejects.toThrow("No active scoring rule");
      expect(
        await scoreCollectionRun(prisma, id, first.collectionRunId),
      ).toEqual(previous);
    } finally {
      await prisma.roleScoringRule.update({
        where,
        data: {
          version: original.version,
          weights: original.weights as Record<string, number>,
          isActive: original.isActive,
        },
      });
    }
  });
});

const groundedSelection = {
  summary: "strength-frameworkRepos",
  strengths: ["strength-frameworkRepos"],
  gaps: ["gap-deployedProjects"],
  actionPlan: ["gap-deployedProjects"],
};

function openAIResponse(selection: unknown = groundedSelection) {
  return Response.json({
    status: "completed",
    output: [
      {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify(selection) }],
      },
    ],
  });
}

function openAIOptions(
  transport: typeof fetch,
  model = "test-model",
  retries = "0",
) {
  return {
    openAI: createOpenAIFeedback(
      {
        OPENAI_API_KEY: "fixture-secret",
        OPENAI_MODEL: model,
        OPENAI_MAX_RETRIES: retries,
      },
      transport,
    )!,
  };
}

describe("PostgreSQL grounded feedback", () => {
  it("reuses equivalent evidence for the same model, prompt, and schema and isolates candidates and runs", async () => {
    const { id } = await candidate("frontend");
    const source = await run(id);
    const score = await scoreCollectionRun(prisma, id, source.collectionRunId);
    const transport = vi.fn<typeof fetch>(async () => openAIResponse());
    const options = openAIOptions(transport);
    const report = await getCandidateFeedback(prisma, id, score.id, options);
    expect(report.modelVersion).toBe("openai:test-model:prompt-v1:schema-v1");
    expect(report.summary).toContain("Frontend Developer assessment.");
    const body = String(transport.mock.calls[0][1]?.body);
    for (const privateValue of [
      id,
      score.id,
      source.collectionRunId,
      source.repositories[0].id,
      "Raw malicious README",
      "Raw untrusted repository description",
      "candidate.example.test",
      "fixture-secret",
    ])
      expect(body).not.toContain(privateValue);
    expect(await getCandidateFeedback(prisma, id, score.id, options)).toEqual(
      report,
    );

    const second = await run(id);
    await expect(
      getCandidateFeedback(prisma, id, score.id, {
        ...options,
        collectionRunId: second.collectionRunId,
      }),
    ).rejects.toThrow("not found for candidate and run");
    const next = await scoreCollectionRun(prisma, id, second.collectionRunId);
    expect(next.evidenceSummary.feedbackKey).toBe(
      score.evidenceSummary.feedbackKey,
    );
    const reused = await getCandidateFeedback(prisma, id, next.id, options);
    expect(reused).toMatchObject({
      candidateScoreId: next.id,
      summary: report.summary,
      groundingCitations: report.groundingCitations,
    });
    expect(transport).toHaveBeenCalledTimes(1);

    const alternate = await getCandidateFeedback(
      prisma,
      id,
      next.id,
      openAIOptions(transport, "another-model"),
    );
    expect(alternate.modelVersion).toBe(
      "openai:another-model:prompt-v1:schema-v1",
    );
    await prisma.feedbackReport.update({
      where: { id: alternate.id },
      data: { modelVersion: "openai:another-model:prompt-v0:schema-v0" },
    });
    expect(
      (
        await getCandidateFeedback(
          prisma,
          id,
          next.id,
          openAIOptions(transport, "another-model"),
        )
      ).modelVersion,
    ).toBe(alternate.modelVersion);

    const third = await run(id, 65);
    const changed = await scoreCollectionRun(prisma, id, third.collectionRunId);
    expect(changed.evidenceSummary.feedbackKey).not.toBe(
      score.evidenceSummary.feedbackKey,
    );
    await getCandidateFeedback(prisma, id, changed.id, options);
    const { id: otherId } = await candidate("frontend");
    const otherRun = await run(otherId);
    const other = await scoreCollectionRun(
      prisma,
      otherId,
      otherRun.collectionRunId,
    );
    await expect(
      getCandidateFeedback(prisma, otherId, score.id, options),
    ).rejects.toThrow("not found for candidate");
    await getCandidateFeedback(prisma, otherId, other.id, options);
    expect(transport).toHaveBeenCalledTimes(5);
    expect(
      await scoreCollectionRun(prisma, id, source.collectionRunId),
    ).toEqual(score);
  });

  it("rejects cached reports with unsupported claims even when their citations and contract look valid", async () => {
    const { id } = await candidate("frontend");
    const first = await run(id);
    const score = await scoreCollectionRun(prisma, id, first.collectionRunId);
    const transport = vi.fn<typeof fetch>(async () => openAIResponse());
    const options = openAIOptions(transport);
    const report = await getCandidateFeedback(prisma, id, score.id, options);
    await prisma.feedbackReport.update({
      where: { id: report.id },
      data: {
        strengths: [
          "Maintained a production cluster. [strength-frameworkRepos]",
        ],
      },
    });
    const next = await run(id);
    const score2 = await scoreCollectionRun(prisma, id, next.collectionRunId);
    const validated = await getCandidateFeedback(
      prisma,
      id,
      score2.id,
      options,
    );
    expect(transport).toHaveBeenCalledTimes(2);
    expect(validated.strengths).toEqual(report.strengths);
  });

  it.each([
    [
      "score manipulation",
      () =>
        openAIResponse({
          ...groundedSelection,
          overallScore: 100,
          readiness: "Ready",
        }),
    ],
    ["service outage", () => new Response(null, { status: 503 })],
  ] as const)(
    "uses deterministic fallback on %s and allows later AI generation",
    async (_reason, response) => {
      const { id } = await candidate("frontend");
      const first = await run(id);
      const score = await scoreCollectionRun(prisma, id, first.collectionRunId);
      const withoutKey = await getCandidateFeedback(prisma, id, score.id);
      expect(withoutKey.modelVersion).toBe("deterministic-v1");
      const transport = vi.fn<typeof fetch>(async () => response());
      const second = await run(id);
      const score2 = await scoreCollectionRun(
        prisma,
        id,
        second.collectionRunId,
      );
      const fallback = await getCandidateFeedback(
        prisma,
        id,
        score2.id,
        openAIOptions(transport),
      );
      expect(transport).toHaveBeenCalledTimes(1);
      expect(fallback).toMatchObject({
        summary: withoutKey.summary,
        modelVersion: withoutKey.modelVersion,
        candidateScoreId: score2.id,
      });
      expect(
        await scoreCollectionRun(prisma, id, second.collectionRunId),
      ).toEqual(score2);

      transport.mockImplementation(async () => openAIResponse());
      const third = await run(id);
      const score3 = await scoreCollectionRun(
        prisma,
        id,
        third.collectionRunId,
      );
      expect(
        (
          await getCandidateFeedback(
            prisma,
            id,
            score3.id,
            openAIOptions(transport),
          )
        ).modelVersion,
      ).toBe("openai:test-model:prompt-v1:schema-v1");
    },
  );

  it.each([200, 503])(
    "blocks writes and further requests after consent is withdrawn during a response with status %s",
    async (status) => {
      const { id } = await candidate("frontend");
      const first = await run(id);
      const score = await scoreCollectionRun(prisma, id, first.collectionRunId);
      const transport = vi.fn<typeof fetch>(async () => {
        await prisma.candidateConsent.updateMany({
          where: { candidateProfileId: id, purpose: "data_collection" },
          data: { granted: false },
        });
        return status === 200
          ? openAIResponse()
          : new Response(null, { status });
      });
      const options = openAIOptions(transport, "test-model", "1");
      await expect(
        getCandidateFeedback(prisma, id, score.id, options),
      ).rejects.toThrow("consent is required");
      await expect(
        getCandidateFeedback(prisma, id, score.id, options),
      ).rejects.toThrow("consent is required");
      expect(transport).toHaveBeenCalledTimes(1);
      expect(
        await prisma.feedbackReport.count({
          where: { candidateScoreId: score.id },
        }),
      ).toBe(0);
    },
  );
});
