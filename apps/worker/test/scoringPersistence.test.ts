import { randomUUID } from "node:crypto";
import type { DeveloperRole } from "@devrank/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedDatabase } from "../../api/prisma/seed";
import { pool, prisma } from "../../api/src/db";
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
          scoringVersion: 1,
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
