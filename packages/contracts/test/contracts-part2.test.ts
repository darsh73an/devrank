import { describe, expect, it } from "vitest";
import {
  AdminUserQuerySchema,
  AdminUserSummarySchema,
  AuditLogQuerySchema,
  AuditLogSchema,
  CandidateAssessmentReportSchema,
  CandidateDiscoveryItemSchema,
  CandidateDiscoveryQuerySchema,
  CandidateScoreSchema,
  CollectionEventLogSchema,
  CollectionRunSchema,
  CollectionStatusResponseSchema,
  ConfidenceLevelSchema,
  CreateJobPostingSchema,
  CreatePipelineEntrySchema,
  DeploymentVerificationSchema,
  FeedbackActionItemSchema,
  FeedbackReportSchema,
  GroundingCitationSchema,
  JobPostingQuerySchema,
  JobPostingSchema,
  JobStatusSchema,
  PIPELINE_STAGE_METADATA,
  PipelineEntrySchema,
  PipelineStageSchema,
  PlatformSnapshotSchema,
  PlatformSnapshotSummarySchema,
  RepositoryEvidenceSchema,
  RoleScoringRuleSchema,
  ScoreComponentItemSchema,
  TriggerCollectionRunSchema,
  UpdateJobPostingSchema,
  UpdatePipelineEntrySchema,
  UpdateRoleScoringRuleSchema,
} from "../src";

const NOW_ISO = "2026-11-28T06:55:00.000Z";
const SAMPLE_CUID = "cjld2cjxh0000qzrmn831i7rn";
const SAMPLE_RUN_ID = "cjld2cjxh0001qzrmn831i7ro";
const SAMPLE_JOB_ID = "seed_job_fullstack_001";

describe("assessment contracts", () => {
  it("validates collection triggers, runs, event logs, and status responses", () => {
    expect(TriggerCollectionRunSchema.parse({})).toEqual({
      forceRefresh: false,
    });
    expect(TriggerCollectionRunSchema.parse({ forceRefresh: true })).toEqual({
      forceRefresh: true,
    });
    expect(
      TriggerCollectionRunSchema.safeParse({ forceRefresh: "yes" }).success,
    ).toBe(false);

    const run = CollectionRunSchema.parse({
      id: SAMPLE_RUN_ID,
      candidateProfileId: SAMPLE_CUID,
      status: "scanning",
      triggeredBy: "candidate_self",
      startedAt: NOW_ISO,
      completedAt: null,
      errorMessage: null,
      metadata: { queuedAt: NOW_ISO },
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(run.status).toBe("scanning");

    const logEntry = CollectionEventLogSchema.parse({
      step: "github_fetch",
      status: "collecting",
      message: "Fetched 12 non-fork GitHub repositories.",
      platform: "github",
      timestamp: NOW_ISO,
    });
    expect(logEntry.platform).toBe("github");

    const statusResponse = CollectionStatusResponseSchema.parse({
      candidateProfileId: SAMPLE_CUID,
      collectionStatus: "scanning",
      latestRun: run,
      progressPercentage: 55,
      logs: [logEntry],
      manualFallbackPlatforms: ["leetcode"],
    });
    expect(statusResponse.manualFallbackPlatforms).toEqual(["leetcode"]);

    expect(
      CollectionStatusResponseSchema.safeParse({
        candidateProfileId: SAMPLE_CUID,
        collectionStatus: "scanning",
        latestRun: run,
        progressPercentage: 101,
        logs: [],
        manualFallbackPlatforms: [],
      }).success,
    ).toBe(false);

    expect(
      CollectionStatusResponseSchema.safeParse({
        candidateProfileId: SAMPLE_CUID,
        collectionStatus: "scanning",
        latestRun: run,
        progressPercentage: -5,
        logs: [],
        manualFallbackPlatforms: [],
      }).success,
    ).toBe(false);
  });

  it("validates platform snapshots, repository evidence, and deployment verifications", () => {
    const snapshot = PlatformSnapshotSchema.parse({
      id: SAMPLE_CUID,
      candidateProfileId: SAMPLE_CUID,
      collectionRunId: SAMPLE_RUN_ID,
      platform: "github",
      collectionMethod: "auto_fetched",
      rawPayload: { publicRepos: 18 },
      normalizedMetrics: { activeRepos: 12, totalStars: 42 },
      trustWeight: 1,
      fetchedAt: NOW_ISO,
      createdAt: NOW_ISO,
    });
    expect(snapshot.trustWeight).toBe(1);

    expect(
      PlatformSnapshotSchema.safeParse({
        ...snapshot,
        trustWeight: 1.2,
      }).success,
    ).toBe(false);

    const summary = PlatformSnapshotSummarySchema.parse({
      id: SAMPLE_CUID,
      candidateProfileId: SAMPLE_CUID,
      collectionRunId: SAMPLE_RUN_ID,
      platform: "leetcode",
      collectionMethod: "manual_entry",
      normalizedMetrics: { problemsSolved: 210 },
      trustWeight: 0.4,
      fetchedAt: NOW_ISO,
      createdAt: NOW_ISO,
    });
    expect(summary.platform).toBe("leetcode");

    const repoEvidence = RepositoryEvidenceSchema.parse({
      id: SAMPLE_CUID,
      candidateProfileId: SAMPLE_CUID,
      collectionRunId: SAMPLE_RUN_ID,
      repoFullName: "samira/devrank-api",
      repoUrl: "https://github.com/samira/devrank-api",
      description: "TypeScript API with Prisma and Vitest",
      primaryLanguage: "TypeScript",
      stars: 15,
      forks: 2,
      isFork: false,
      commitCount: 94,
      lastPushedAt: NOW_ISO,
      detectedSignals: {
        backendFrameworks: ["Express"],
        databases: ["PostgreSQL", "Prisma"],
        hasApiRoutes: true,
        hasDatabaseEvidence: true,
        hasTests: true,
        hasDocker: true,
        hasReadme: true,
      },
      qualityScore: 86.5,
      isDuplicate: false,
      createdAt: NOW_ISO,
    });
    expect(repoEvidence.detectedSignals.hasDocker).toBe(true);
    expect(repoEvidence.detectedSignals.frontendFrameworks).toEqual([]);

    expect(
      RepositoryEvidenceSchema.safeParse({
        ...repoEvidence,
        qualityScore: 105,
      }).success,
    ).toBe(false);

    expect(
      RepositoryEvidenceSchema.safeParse({
        ...repoEvidence,
        repoUrl: "ftp://github.com/samira/devrank-api",
      }).success,
    ).toBe(false);

    const deployment = DeploymentVerificationSchema.parse({
      id: SAMPLE_CUID,
      candidateProfileId: SAMPLE_CUID,
      collectionRunId: SAMPLE_RUN_ID,
      url: "https://demo.samira.dev",
      isReachable: true,
      httpStatus: 200,
      responseTimeMs: 145,
      hasSsl: true,
      verifiedAt: NOW_ISO,
      createdAt: NOW_ISO,
    });
    expect(deployment.isReachable).toBe(true);

    expect(
      DeploymentVerificationSchema.safeParse({
        ...deployment,
        httpStatus: 99,
      }).success,
    ).toBe(false);
  });
});

describe("scoring and feedback contracts", () => {
  it("validates confidence levels, role scoring rules, and weight sum tolerance", () => {
    expect(ConfidenceLevelSchema.options).toEqual([
      "high",
      "medium",
      "low",
      "insufficient",
    ]);

    const validRule = RoleScoringRuleSchema.parse({
      id: SAMPLE_CUID,
      role: "full_stack",
      version: 1,
      weights: {
        frameworkRepos: 0.2,
        apiProjects: 0.2,
        deployedProjects: 0.15,
        projectDepth: 0.15,
        databaseEvidence: 0.1,
        testingAndDocker: 0.1,
        codingProfile: 0.1,
      },
      thresholds: {
        ready: 75,
        trainable: 50,
        needsGrowth: 0,
        highConfidenceTrust: 0.7,
        mediumConfidenceTrust: 0.4,
      },
      minEvidenceRules: {
        minPlatforms: 1,
        requiredPlatforms: ["github"],
        requiredComponents: ["frameworkRepos", "apiProjects", "projectDepth"],
        minRepositories: 2,
      },
      isActive: true,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(validRule.role).toBe("full_stack");

    // Within +/-0.001 tolerance passes
    expect(
      UpdateRoleScoringRuleSchema.safeParse({
        weights: {
          codingProfile: 0.4,
          projectDepth: 0.25,
          testingAndDocker: 0.2,
          githubActivity: 0.1505,
        },
        isActive: true,
      }).success,
    ).toBe(true);

    // Outside tolerance fails
    expect(
      UpdateRoleScoringRuleSchema.safeParse({
        weights: {
          codingProfile: 0.4,
          projectDepth: 0.25,
          testingAndDocker: 0.2,
          githubActivity: 0.14,
        },
      }).success,
    ).toBe(false);

    // Negative weight fails even if sum is 1.0
    expect(
      UpdateRoleScoringRuleSchema.safeParse({
        weights: {
          codingProfile: 1.1,
          projectDepth: -0.1,
        },
      }).success,
    ).toBe(false);

    // Invalid threshold ordering fails
    expect(
      UpdateRoleScoringRuleSchema.safeParse({
        thresholds: {
          ready: 40,
          trainable: 50,
          needsGrowth: 0,
          highConfidenceTrust: 0.7,
          mediumConfidenceTrust: 0.4,
        },
      }).success,
    ).toBe(false);
  });

  it("validates candidate score, feedback report, and combined assessment report DTOs", () => {
    const component = ScoreComponentItemSchema.parse({
      key: "apiProjects",
      label: "API Projects",
      rawScore: 84,
      weight: 0.2,
      effectiveWeight: 0.2,
      weightedScore: 16.8,
      isRequired: true,
      isAvailable: true,
      notes: "2 Express/Prisma services detected",
    });

    const score = CandidateScoreSchema.parse({
      id: SAMPLE_CUID,
      candidateProfileId: SAMPLE_CUID,
      collectionRunId: SAMPLE_RUN_ID,
      role: "full_stack",
      overallScore: 81.5,
      confidenceLevel: "high",
      dataTrustScore: 0.88,
      isInsufficientData: false,
      componentBreakdown: [component],
      evidenceSummary: {
        platformsLinked: 3,
        verifiedPlatforms: 2,
        repositoriesAnalyzed: 6,
        deploymentsVerified: 1,
        missingRequiredComponents: [],
      },
      scoredAt: NOW_ISO,
      createdAt: NOW_ISO,
    });
    expect(score.overallScore).toBe(81.5);

    expect(
      CandidateScoreSchema.safeParse({
        ...score,
        overallScore: 101,
      }).success,
    ).toBe(false);

    expect(
      CandidateScoreSchema.safeParse({
        ...score,
        dataTrustScore: -0.1,
      }).success,
    ).toBe(false);

    const citation = GroundingCitationSchema.parse({
      sourceType: "repository_evidence",
      sourceId: SAMPLE_CUID,
      label: "samira/devrank-api",
      detail: "Contains Vitest test suite and Dockerfile",
    });

    const actionItem = FeedbackActionItemSchema.parse({
      title: "Add end-to-end deployment health checks",
      description: "Expose a /ready endpoint verifying database connectivity.",
      priority: "medium",
      targetComponent: "testingAndDocker",
      estimatedImpact: "+5 points",
    });

    const feedback = FeedbackReportSchema.parse({
      id: SAMPLE_CUID,
      candidateProfileId: SAMPLE_CUID,
      candidateScoreId: SAMPLE_CUID,
      role: "full_stack",
      summary: "Strong full-stack execution across TypeScript APIs and UI.",
      strengths: ["Consistent API architecture with Prisma migrations"],
      gaps: ["Limited automated frontend component test coverage"],
      actionPlan: [actionItem],
      groundingCitations: [citation],
      modelVersion: "gpt-4o-mini-2026",
      generatedAt: NOW_ISO,
      createdAt: NOW_ISO,
    });

    const report = CandidateAssessmentReportSchema.parse({
      candidateProfileId: SAMPLE_CUID,
      targetRole: "full_stack",
      latestScore: score,
      feedbackReport: feedback,
      repositoryEvidences: [],
      deploymentVerifications: [],
      platformSnapshots: [],
    });
    expect(report.latestScore?.confidenceLevel).toBe("high");
  });
});

describe("jobs and candidate discovery contracts", () => {
  it("validates job creation, partial updates, query filters, and full job DTOs", () => {
    expect(JobStatusSchema.options).toEqual(["draft", "open", "closed"]);

    const created = CreateJobPostingSchema.parse({
      title: "Backend Engineer",
      description: "Build resilient Node.js and PostgreSQL services.",
      targetRole: "backend",
      requiredSkills: ["TypeScript", "PostgreSQL", "Docker"],
    });
    expect(created.status).toBe("draft");
    expect(created.isRemote).toBe(false);

    // More than 20 requiredSkills fails
    expect(
      CreateJobPostingSchema.safeParse({
        title: "Backend Engineer",
        description: "Build APIs.",
        targetRole: "backend",
        requiredSkills: Array.from({ length: 21 }, (_, idx) => `Skill-${idx}`),
      }).success,
    ).toBe(false);

    // Invalid minScore fails
    expect(
      CreateJobPostingSchema.safeParse({
        title: "Backend Engineer",
        description: "Build APIs.",
        targetRole: "backend",
        minScore: 105,
      }).success,
    ).toBe(false);

    // Partial update must not inject creation defaults
    const partialUpdate = UpdateJobPostingSchema.parse({
      title: "Senior Backend Engineer",
    });
    expect(partialUpdate).toEqual({ title: "Senior Backend Engineer" });

    const jobQuery = JobPostingQuerySchema.parse({
      page: "2",
      limit: "10",
      targetRole: "backend",
      status: "open",
      isRemote: "false",
      search: "postgres",
    });
    expect(jobQuery).toEqual({
      page: 2,
      limit: 10,
      targetRole: "backend",
      status: "open",
      isRemote: false,
      search: "postgres",
    });

    expect(
      JobPostingQuerySchema.safeParse({ isRemote: "invalid" }).success,
    ).toBe(false);

    expect(
      JobPostingSchema.safeParse({
        id: SAMPLE_JOB_ID,
        recruiterProfileId: SAMPLE_CUID,
        title: "Full Stack Software Engineer",
        description: "Build TypeScript apps.",
        targetRole: "full_stack",
        experienceLevel: "mid",
        location: "Remote",
        isRemote: true,
        minScore: 70,
        requiredSkills: ["TypeScript", "React"],
        status: "open",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      }).success,
    ).toBe(true);
  });

  it("validates candidate discovery queries and discovery item DTOs", () => {
    const queryFromCsv = CandidateDiscoveryQuerySchema.parse({
      targetRole: "full_stack",
      experienceLevel: "mid",
      minScore: "75",
      minDataTrust: "0.6",
      skills: "TypeScript, React , PostgreSQL",
      search: "samira",
    });
    expect(queryFromCsv.skills).toEqual(["TypeScript", "React", "PostgreSQL"]);
    expect(queryFromCsv.minScore).toBe(75);
    expect(queryFromCsv.minDataTrust).toBe(0.6);

    expect(
      CandidateDiscoveryQuerySchema.safeParse({ minDataTrust: 1.5 }).success,
    ).toBe(false);

    const item = CandidateDiscoveryItemSchema.parse({
      candidateProfileId: SAMPLE_CUID,
      userId: SAMPLE_CUID,
      name: "Samira Patel",
      email: null,
      targetRole: "full_stack",
      experienceLevel: "mid",
      location: "Bengaluru, India",
      portfolioUrl: "https://samira.dev",
      overallScore: 84,
      confidenceLevel: "high",
      dataTrustScore: 0.9,
      isInsufficientData: false,
      verifiedPlatforms: ["github", "leetcode"],
      topSkills: ["TypeScript", "React", "PostgreSQL"],
      canOutreach: true,
      canViewContact: false,
      scoredAt: NOW_ISO,
    });
    expect(item.email).toBeNull();
    expect(item.canViewContact).toBe(false);
  });
});

describe("pipeline contracts", () => {
  it("validates pipeline stages, metadata, creation/update payloads, and DTOs", () => {
    expect(PipelineStageSchema.options).toEqual([
      "shortlisted",
      "screening",
      "interview",
      "offer",
      "hired",
      "rejected",
    ]);

    for (const stage of PipelineStageSchema.options) {
      expect(PIPELINE_STAGE_METADATA[stage].label.length).toBeGreaterThan(0);
    }
    expect(PIPELINE_STAGE_METADATA.hired.isTerminal).toBe(true);
    expect(PIPELINE_STAGE_METADATA.rejected.isTerminal).toBe(true);
    expect(PIPELINE_STAGE_METADATA.interview.isTerminal).toBe(false);

    const created = CreatePipelineEntrySchema.parse({
      jobPostingId: SAMPLE_JOB_ID,
      candidateProfileId: SAMPLE_CUID,
      recruiterRating: 5,
      notes: "Strong system design background.",
    });
    expect(created.stage).toBe("shortlisted");

    expect(
      CreatePipelineEntrySchema.safeParse({
        jobPostingId: SAMPLE_JOB_ID,
        candidateProfileId: SAMPLE_CUID,
        recruiterRating: 0,
      }).success,
    ).toBe(false);

    expect(
      CreatePipelineEntrySchema.safeParse({
        jobPostingId: SAMPLE_JOB_ID,
        candidateProfileId: SAMPLE_CUID,
        recruiterRating: 6,
      }).success,
    ).toBe(false);

    expect(
      CreatePipelineEntrySchema.safeParse({
        jobPostingId: SAMPLE_JOB_ID,
        candidateProfileId: SAMPLE_CUID,
        recruiterRating: 3.5,
      }).success,
    ).toBe(false);

    expect(
      UpdatePipelineEntrySchema.safeParse({
        stage: "hired",
        recruiterRating: 5,
        hiredOutcome: true,
      }).success,
    ).toBe(true);

    expect(
      PipelineEntrySchema.safeParse({
        id: SAMPLE_CUID,
        jobPostingId: SAMPLE_JOB_ID,
        candidateProfileId: SAMPLE_CUID,
        stage: "interview",
        notes: "Passed technical round 1",
        recruiterRating: 4,
        hiredOutcome: null,
        updatedByUserId: SAMPLE_CUID,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      }).success,
    ).toBe(true);
  });
});

describe("admin contracts", () => {
  it("validates audit logs, audit log queries, and admin user queries", () => {
    const log = AuditLogSchema.parse({
      id: SAMPLE_CUID,
      actorUserId: SAMPLE_CUID,
      action: "SCORING_RULE_UPDATED",
      entityType: "RoleScoringRule",
      entityId: SAMPLE_CUID,
      metadata: { role: "backend", version: 2 },
      createdAt: NOW_ISO,
    });
    expect(log.action).toBe("SCORING_RULE_UPDATED");

    const auditQuery = AuditLogQuerySchema.parse({
      page: "1",
      limit: "25",
      actorUserId: SAMPLE_CUID,
      entityType: "RoleScoringRule",
      action: "SCORING_RULE_UPDATED",
    });
    expect(auditQuery.limit).toBe(25);

    expect(
      AuditLogQuerySchema.safeParse({
        actorUserId: "invalid/id",
      }).success,
    ).toBe(false);

    const userQuery = AdminUserQuerySchema.parse({
      role: "recruiter",
      search: "alex",
    });
    expect(userQuery).toEqual({
      page: 1,
      limit: 20,
      role: "recruiter",
      search: "alex",
    });

    expect(AdminUserQuerySchema.safeParse({ role: "superadmin" }).success).toBe(
      false,
    );

    expect(
      AdminUserSummarySchema.safeParse({
        id: SAMPLE_CUID,
        clerkUserId: "seed_recruiter_001",
        email: "recruiter@devrank.local",
        name: "Alex Rivera",
        role: "recruiter",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      }).success,
    ).toBe(true);
  });
});
