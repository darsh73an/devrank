import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import * as fleet from "../src/collection/workerCapabilities";
import { seedScoringRules, seedDatabase } from "../prisma/seed";
import { app } from "../src";
import { pool, prisma } from "../src/db";

describe("health endpoints", () => {
  it("reports process health", async () => {
    const response = await request(app).get("/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("disables shared caching and content sniffing for API errors", async () => {
    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Origin", "https://untrusted.example");
    expect(response.status).toBe(401);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("returns a fixed malformed JSON error without reflecting the request body", async () => {
    const response = await request(app)
      .post("/api/v1/auth/role")
      .type("json")
      .send("sensitive-malformed-content");
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      "Request body contains invalid JSON",
    );
    expect(response.text).not.toContain("sensitive-malformed-content");
  });

  it("reports readiness only with an active worker and complete scoring rules", async () => {
    await seedScoringRules(prisma);
    const probe = vi
      .spyOn(fleet, "readWorkerFleet")
      .mockResolvedValue({ online: false, authorized: false });
    try {
      await request(app).get("/ready").expect(503, { status: "unready" });
      probe.mockResolvedValue({ online: true, authorized: false });
      const response = await request(app).get("/ready");
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: "ready" });
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("CLERK_SECRET_KEY", "");
      await request(app).get("/ready").expect(503, { status: "unready" });
      await request(app).get("/health").expect(200, { status: "ok" });
    } finally {
      vi.unstubAllEnvs();
      probe.mockRestore();
    }
  });

  it("reports unready when PostgreSQL is unavailable", async () => {
    const query = vi
      .spyOn(prisma, "$queryRaw")
      .mockRejectedValueOnce(new Error("database unavailable"));
    const response = await request(app).get("/ready");
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "unready" });
    query.mockRestore();
  });
});

describe("core Prisma constraints", () => {
  const suffix = `${Date.now()}-${Math.random()}`;
  const clerkUserId = `test-${suffix}`;

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { clerkUserId } });
  });

  it("enforces unique user identity and one profile per user", async () => {
    const user = await prisma.user.create({
      data: { clerkUserId, email: `test-${suffix}@example.test` },
    });
    const profile = await prisma.candidateProfile.create({
      data: { userId: user.id },
    });
    expect(profile.collectionStatus).toBe("pending");

    await expect(
      prisma.user.create({
        data: { clerkUserId, email: `other-${suffix}@example.test` },
      }),
    ).rejects.toMatchObject({ code: "P2002" });

    await expect(
      prisma.candidateProfile.create({ data: { userId: user.id } }),
    ).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("enforces a single account per platform on a candidate profile", async () => {
    const user = await prisma.user.create({
      data: { clerkUserId: `${clerkUserId}-platform` },
    });
    const profile = await prisma.candidateProfile.create({
      data: { userId: user.id },
    });
    await prisma.platformAccount.create({
      data: {
        candidateProfileId: profile.id,
        platform: "github",
        handle: "first",
      },
    });
    await expect(
      prisma.platformAccount.create({
        data: {
          candidateProfileId: profile.id,
          platform: "github",
          handle: "second",
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    await prisma.user.delete({ where: { id: user.id } });
  });

  it("stores all seven platforms and the extended candidate profile fields", async () => {
    const user = await prisma.user.create({
      data: { clerkUserId: `${clerkUserId}-all-platforms` },
    });
    const profile = await prisma.candidateProfile.create({
      data: {
        userId: user.id,
        deploymentUrls: [
          "https://app.example.test",
          "https://demo.example.test",
        ],
        experienceLevel: "junior",
        portfolioUrl: "https://portfolio.example.test",
      },
    });
    const platforms = [
      "github",
      "leetcode",
      "codeforces",
      "codewars",
      "atcoder",
      "gfg",
      "codechef",
    ] as const;

    const accounts = await Promise.all(
      platforms.map((platform) =>
        prisma.platformAccount.create({
          data: {
            candidateProfileId: profile.id,
            platform,
            handle: `${platform}-user`,
          },
        }),
      ),
    );

    expect(accounts.map(({ platform }) => platform)).toEqual(platforms);
    expect(
      accounts.every(
        ({ collectionMethod }) => collectionMethod === "auto_fetched",
      ),
    ).toBe(true);
    const manualAccount = await prisma.platformAccount.update({
      where: {
        candidateProfileId_platform: {
          candidateProfileId: profile.id,
          platform: "codewars",
        },
      },
      data: { collectionMethod: "manual_entry" },
    });
    expect(manualAccount.collectionMethod).toBe("manual_entry");
    const hybridAccount = await prisma.platformAccount.update({
      where: {
        candidateProfileId_platform: {
          candidateProfileId: profile.id,
          platform: "atcoder",
        },
      },
      data: { collectionMethod: "hybrid" },
    });
    expect(hybridAccount.collectionMethod).toBe("hybrid");

    const savedProfile = await prisma.candidateProfile.findUniqueOrThrow({
      where: { id: profile.id },
    });
    expect(savedProfile.deploymentUrls).toEqual([
      "https://app.example.test",
      "https://demo.example.test",
    ]);
    expect(savedProfile.experienceLevel).toBe("junior");
    expect(savedProfile.portfolioUrl).toBe("https://portfolio.example.test");

    await prisma.user.delete({ where: { id: user.id } });
  });
});

describe("assessment, scoring, and pipeline Prisma models", () => {
  const suffix = `${Date.now()}-${Math.random()}`;
  const createdClerkIds: string[] = [];

  afterAll(async () => {
    if (createdClerkIds.length > 0) {
      await prisma.user.deleteMany({
        where: { clerkUserId: { in: createdClerkIds } },
      });
    }
  });

  it("seeds all 4 active RoleScoringRule rows and sample dev records idempotently", async () => {
    await seedDatabase(prisma);
    await seedDatabase(prisma);

    const rules = await prisma.roleScoringRule.findMany({
      orderBy: { role: "asc" },
    });
    expect(rules.map((rule) => rule.role).sort()).toEqual([
      "backend",
      "frontend",
      "full_stack",
      "sde",
    ]);

    for (const rule of rules) {
      expect(rule.isActive).toBe(true);
      expect(rule.version).toBeGreaterThanOrEqual(1);
      const weights = rule.weights as Record<string, number>;
      const totalWeight = Object.values(weights).reduce(
        (sum, value) => sum + value,
        0,
      );
      expect(totalWeight).toBeCloseTo(1, 6);
      expect(rule.thresholds).toMatchObject({
        ready: expect.any(Number),
        trainable: expect.any(Number),
      });
      expect(rule.minEvidenceRules).toMatchObject({
        minPlatforms: expect.any(Number),
      });
    }

    const weightSignatures = new Set(
      rules.map((rule) => JSON.stringify(rule.weights)),
    );
    expect(weightSignatures.size).toBe(4);

    const [admin, recruiter, candidate] = await Promise.all([
      prisma.user.findUnique({ where: { clerkUserId: "seed_admin_001" } }),
      prisma.user.findUnique({
        where: { clerkUserId: "seed_recruiter_001" },
        include: { recruiterProfile: { include: { jobPostings: true } } },
      }),
      prisma.user.findUnique({
        where: { clerkUserId: "seed_candidate_001" },
        include: { candidateProfile: true },
      }),
    ]);

    expect(admin?.role).toBe("admin");
    expect(recruiter?.role).toBe("recruiter");
    expect(recruiter?.recruiterProfile?.jobPostings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "seed_job_fullstack_001",
          status: "open",
          targetRole: "full_stack",
        }),
      ]),
    );
    expect(candidate?.role).toBe("candidate");
    expect(candidate?.candidateProfile?.targetRole).toBe("full_stack");
  });

  it("enforces unique (jobPostingId, candidateProfileId) on PipelineEntry and SetNull on updater deletion", async () => {
    const recruiterClerkId = `test-recruiter-${suffix}`;
    const candidateClerkId = `test-candidate-${suffix}`;
    const updaterClerkId = `test-updater-${suffix}`;
    createdClerkIds.push(recruiterClerkId, candidateClerkId, updaterClerkId);

    const [recruiterUser, candidateUser, updaterUser] = await Promise.all([
      prisma.user.create({
        data: { clerkUserId: recruiterClerkId, role: "recruiter" },
      }),
      prisma.user.create({
        data: { clerkUserId: candidateClerkId, role: "candidate" },
      }),
      prisma.user.create({
        data: { clerkUserId: updaterClerkId, role: "admin" },
      }),
    ]);

    const [recruiterProfile, candidateProfile] = await Promise.all([
      prisma.recruiterProfile.create({
        data: { userId: recruiterUser.id, companyName: "Test Corp" },
      }),
      prisma.candidateProfile.create({
        data: { userId: candidateUser.id, targetRole: "backend" },
      }),
    ]);

    const jobPosting = await prisma.jobPosting.create({
      data: {
        recruiterProfileId: recruiterProfile.id,
        title: "Backend Engineer",
        description: "Build APIs and data pipelines.",
        targetRole: "backend",
        status: "open",
      },
    });

    const entry = await prisma.pipelineEntry.create({
      data: {
        jobPostingId: jobPosting.id,
        candidateProfileId: candidateProfile.id,
        updatedByUserId: updaterUser.id,
        notes: "Strong API portfolio",
        recruiterRating: 4,
      },
    });
    expect(entry.stage).toBe("shortlisted");

    await expect(
      prisma.pipelineEntry.create({
        data: {
          jobPostingId: jobPosting.id,
          candidateProfileId: candidateProfile.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });

    await prisma.user.delete({ where: { id: updaterUser.id } });
    const entryAfterUpdaterDelete =
      await prisma.pipelineEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(entryAfterUpdaterDelete.updatedByUserId).toBeNull();
  });

  it("cascades CollectionRun deletion to snapshots, repositories, deployments, scores, and feedback", async () => {
    const candidateClerkId = `test-cascade-${suffix}`;
    createdClerkIds.push(candidateClerkId);

    const user = await prisma.user.create({
      data: { clerkUserId: candidateClerkId, role: "candidate" },
    });
    const profile = await prisma.candidateProfile.create({
      data: { userId: user.id, targetRole: "sde" },
    });
    const run = await prisma.collectionRun.create({
      data: {
        candidateProfileId: profile.id,
        status: "done",
        triggeredBy: user.id,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });

    const snapshot = await prisma.platformSnapshot.create({
      data: {
        candidateProfileId: profile.id,
        collectionRunId: run.id,
        platform: "github",
        collectionMethod: "auto_fetched",
        rawPayload: { login: "octocat" },
        normalizedMetrics: { publicRepos: 12 },
        trustWeight: 1,
      },
    });

    const repo = await prisma.repositoryEvidence.create({
      data: {
        candidateProfileId: profile.id,
        collectionRunId: run.id,
        repoFullName: "octocat/hello-world",
        repoUrl: "https://github.com/octocat/hello-world",
        primaryLanguage: "TypeScript",
        stars: 10,
        forks: 2,
        isFork: false,
        commitCount: 42,
        detectedSignals: { hasTests: true, hasDocker: true },
        qualityScore: 84,
      },
    });

    const deployment = await prisma.deploymentVerification.create({
      data: {
        candidateProfileId: profile.id,
        collectionRunId: run.id,
        url: "https://hello-world.example.test",
        isReachable: true,
        httpStatus: 200,
        responseTimeMs: 120,
        hasSsl: true,
      },
    });

    const score = await prisma.candidateScore.create({
      data: {
        candidateProfileId: profile.id,
        collectionRunId: run.id,
        role: "sde",
        overallScore: 82.5,
        confidenceLevel: "high",
        dataTrustScore: 0.95,
        componentBreakdown: { codingProfile: 80, projectDepth: 85 },
        evidenceSummary: { repoCount: 1 },
      },
    });

    const report = await prisma.feedbackReport.create({
      data: {
        candidateProfileId: profile.id,
        candidateScoreId: score.id,
        role: "sde",
        summary: "Solid engineering fundamentals and verified repositories.",
        strengths: ["Consistent commit history", "Dockerized test setup"],
        gaps: ["Add competitive programming benchmark"],
        actionPlan: ["Link LeetCode profile for higher confidence"],
        groundingCitations: [{ type: "repo", id: repo.id }],
        modelVersion: "deterministic-v1",
      },
    });

    await prisma.collectionRun.delete({ where: { id: run.id } });

    const [
      remainingSnapshots,
      remainingRepos,
      remainingDeployments,
      remainingScores,
      remainingReports,
      existingProfile,
    ] = await Promise.all([
      prisma.platformSnapshot.count({ where: { id: snapshot.id } }),
      prisma.repositoryEvidence.count({ where: { id: repo.id } }),
      prisma.deploymentVerification.count({ where: { id: deployment.id } }),
      prisma.candidateScore.count({ where: { id: score.id } }),
      prisma.feedbackReport.count({ where: { id: report.id } }),
      prisma.candidateProfile.findUnique({ where: { id: profile.id } }),
    ]);

    expect(remainingSnapshots).toBe(0);
    expect(remainingRepos).toBe(0);
    expect(remainingDeployments).toBe(0);
    expect(remainingScores).toBe(0);
    expect(remainingReports).toBe(0);
    expect(existingProfile).not.toBeNull();
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await pool.end();
});
