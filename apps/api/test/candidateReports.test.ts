import { attributedGithub } from "./ownershipFixture";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  CandidateReportEvidenceSchema,
  CandidateReportSchema,
  PublicScorecardSchema,
  ScorecardShareSchema,
  ScorecardShareStatusSchema,
} from "@devrank/contracts";
import express from "express";
import { PDFDocument, PDFPage } from "pdf-lib";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import {
  createAssessmentReportsRouter,
  publicScorecardRouter,
} from "../src/routes/assessmentReports";
import { createCandidateRouter } from "../src/routes/candidate";
import { createRecruiterResumeRouter } from "../src/routes/candidateResumes";
import { scoreCollectionRun } from "../../worker/src/scoring/persistence";
import { seedDatabase } from "../prisma/seed";
import { createAssessmentPdf } from "../src/services/assessmentPdf";

const prefix = `reports-${randomUUID()}`;
const privateText = "private-fixture-secret@example.test";
const accountId = (label: string) => `${prefix}-${label}`;
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: accountId(label),
    email: null,
    name: null,
  }),
});
const app = express();
app.use(requestId, express.json());
app.use("/api/v1/report", createAssessmentReportsRouter(auth));
app.use("/api/v1/candidate", createCandidateRouter(auth));
app.use("/api/v1/public/scorecards", publicScorecardRouter);
app.use("/api/v1/recruiter", createRecruiterResumeRouter(auth));
app.use(errorHandler);

const browse = () => request(app);
const headers = (label: string) => ({ Authorization: `Bearer ${label}` });
const reportPath = "/api/v1/report";
const evidencePath = "/api/v1/candidate/evidence";
const sharePath = "/api/v1/candidate/scorecard/share";
const resumePath = "/api/v1/candidate/resume";
const recruiterPath = (candidateId: string) =>
  `/api/v1/recruiter/candidates/${candidateId}/resume`;

const candidate = (label: string) =>
  prisma.candidateProfile.findFirstOrThrow({
    where: { user: { clerkUserId: accountId(label) } },
  });
const consent = (label: string, purpose: string, granted = true) =>
  browse()
    .put("/api/v1/candidate/consents")
    .set(headers(label))
    .send({ consents: [{ purpose, granted, policyVersion: "1.0.0" }] });
const share = (
  label: string,
  input: { scoreId?: string; expiresInSeconds?: number } = {},
) => browse().post(sharePath).set(headers(label)).send(input);
const makeRun = (candidateProfileId: string) =>
  prisma.collectionRun.create({ data: { candidateProfileId, status: "done" } });
const commitSha = "a".repeat(40);
const treeSha = "b".repeat(40);
const file = { path: "src/server.ts", blobSha: "c".repeat(40) };

async function makeScore(
  candidateProfileId: string,
  collectionRunId: string,
  overallScore: number,
  scoredAt: Date,
  evidenceSummary = {},
  attributed = false,
) {
  const ownershipAttribution = attributed
    ? await attributedGithub(candidateProfileId)
    : undefined;
  return prisma.candidateScore.create({
    data: {
      candidateProfileId,
      collectionRunId,
      role: "backend",
      overallScore,
      scoredAt,
      confidenceLevel: "high",
      dataTrustScore: 0.75,
      componentBreakdown: [
        {
          key: "apiProjects",
          label: "API Projects",
          available: true,
          isAvailable: true,
          rawScore: overallScore,
          weightedScore: overallScore,
          weight: 1,
          effectiveWeight: 1,
          isRequired: false,
          notes: privateText,
        },
        {
          key: "databaseEvidence",
          label: "Database Evidence",
          isAvailable: false,
          rawScore: 0,
          weightedScore: 0,
          weight: 0,
          effectiveWeight: 0,
          isRequired: false,
        },
      ],
      evidenceSummary: {
        readiness: overallScore >= 75 ? "Ready" : "Trainable",
        ...evidenceSummary,
        ...(ownershipAttribution && { ownershipAttribution }),
      },
    },
  });
}

async function makePdf(useObjectStreams = true, active = false) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText("Candidate resume fixture");
  if (active) doc.addJavaScript("resume-action", "void 0");
  return Buffer.from(await doc.save({ useObjectStreams }));
}

function upload(
  label: string,
  bytes: Buffer,
  mime = "application/pdf",
  filename = "My Resume.pdf",
) {
  return browse()
    .post(resumePath)
    .set(headers(label))
    .set("Content-Type", mime)
    .set("X-Resume-Filename", filename)
    .send(bytes);
}

function download(path: string, label: string) {
  return browse()
    .get(path)
    .set(headers(label))
    .buffer(true)
    .parse((response, callback) => {
      const body: Buffer[] = [];
      response.on("data", (chunk: Buffer) => body.push(chunk));
      response.on("end", () => callback(null, Buffer.concat(body)));
    });
}

beforeAll(async () => {
  await seedDatabase(prisma);
  await Promise.all(
    [
      "report",
      "export",
      "other",
      "empty",
      "share",
      "expiry",
      "resume",
      "private",
      "delete",
      "unchanged",
      "explanation",
      "history",
      "quality",
      "history-window",
      "dashboard",
      "pdf",
      "reviewer",
      "unrelated",
    ].map((label) => {
      const isRecruiter = label === "reviewer" || label === "unrelated";
      return prisma.user.create({
        data: {
          clerkUserId: accountId(label),
          ...(isRecruiter
            ? { role: "recruiter", recruiterProfile: { create: {} } }
            : { candidateProfile: { create: { targetRole: "backend" } } }),
        },
      });
    }),
  );
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  const where = { clerkUserId: { startsWith: prefix } };
  try {
    await prisma.auditLog.deleteMany({ where: { actor: where } });
    await prisma.user.deleteMany({ where });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
});

describe("candidate assessment reports", () => {
  it("explains stored scoring inputs and evidence gaps only on the owner’s report", async () => {
    const label = "explanation";
    const owner = await candidate(label);
    await consent(label, "data_collection").expect(200);
    const emptyRun = await makeRun(owner.id);
    const empty = await scoreCollectionRun(prisma, owner.id, emptyRun.id);
    const run = await makeRun(owner.id);
    const scope = { candidateProfileId: owner.id, collectionRunId: run.id };
    await Promise.all([
      prisma.repositoryEvidence.create({
        data: {
          ...scope,
          repoFullName: "fixture/explained",
          repoUrl: "https://github.com/fixture/explained",
          qualityScore: 70,
          detectedSignals: {
            signals: ["api_routes"],
            scanStatus: "complete",
            provenance: { treeSha },
          },
        },
      }),
      prisma.platformSnapshot.create({
        data: {
          ...scope,
          platform: "leetcode",
          collectionMethod: "manual_entry",
          rawPayload: {},
          normalizedMetrics: { problemsSolved: 10 },
          trustWeight: 0,
        },
      }),
      prisma.deploymentVerification.create({
        data: {
          ...scope,
          url: "https://projects.example.test/failed",
          isReachable: false,
          httpStatus: 503,
          hasSsl: true,
        },
      }),
    ]);
    const snapshot = await scoreCollectionRun(prisma, owner.id, run.id);
    const read = (scoreId: string, viewer = label) =>
      browse().get(reportPath).query({ scoreId }).set(headers(viewer));
    const { latestScore, evidence } = CandidateReportSchema.parse(
      (await read(snapshot.id).expect(200)).body.data,
    );
    expect(latestScore).toMatchObject({
      scoringVersion: snapshot.evidenceSummary.scoringVersion,
      scoringRuleVersion: snapshot.evidenceSummary.scoringRuleVersion,
      overallScore: snapshot.overallScore,
      readiness: snapshot.evidenceSummary.readiness,
      dataTrustScore: 2 / 3,
      explanation: {
        readyThreshold: 75,
        trainableThreshold: 50,
        trustCounts: { fetched: 1, verified: 1, self_reported: 1 },
      },
    });
    expect(latestScore?.componentBreakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "apiProjects",
          rawScore: 100,
          weight: 0.25,
        }),
        expect.objectContaining({
          key: "databaseEvidence",
          rawScore: 0,
          status: "observed",
        }),
      ]),
    );
    expect(evidence.deploymentVerifications[0]?.status).toBe(
      "observed_failure",
    );
    const insufficient = CandidateReportSchema.parse(
      (await read(empty.id).expect(200)).body.data,
    );
    expect(insufficient.latestScore).toMatchObject({
      overallScore: null,
      readiness: "Insufficient Data",
      dataTrustScore: null,
      explanation: {
        trustCounts: { fetched: 0, verified: 0, self_reported: 0 },
      },
    });
    expect(insufficient.evidence).toMatchObject({
      missingPlatforms: ["github"],
      platformShortfall: 1,
      repositoryShortfall: 1,
      missingRequiredComponents: ["apiProjects", "projectDepth"],
    });
    await read(snapshot.id, "other").expect(404);
    await consent(label, "scorecard_sharing").expect(200);
    const blocked = await share(label, { scoreId: snapshot.id }).expect(409);
    expect(blocked.body.error.message).toContain("unattributed evidence");
  });

  it("shows stored quality findings and exclusions only for the selected assessment", async () => {
    const owner = await candidate("quality");
    const prior = await makeRun(owner.id);
    const legacy = await makeScore(
      owner.id,
      prior.id,
      82,
      new Date("2026-11-20"),
      {
        scoringVersion: 1,
      },
    );
    const run = await makeRun(owner.id);
    const scope = { candidateProfileId: owner.id, collectionRunId: run.id };
    const snapshot = await prisma.platformSnapshot.create({
      data: {
        ...scope,
        platform: "github",
        collectionMethod: "auto_fetched",
        rawPayload: {},
        normalizedMetrics: {
          repositoryScan: {
            exclusions: [
              {
                repoFullName: "fixture/starter",
                reason: "starter_template",
                provenance: {
                  commitSha,
                  files: [{ ...file, raw: privateText }],
                },
              },
              {
                repoFullName: "fixture/copied",
                reason: "duplicate_tree",
                duplicateOf: "fixture/repo",
                provenance: { commitSha, treeSha },
              },
              { repoFullName: "fixture/fork", reason: "fork", provenance: {} },
            ],
          },
        },
        trustWeight: 1,
      },
    });
    const repo = await prisma.repositoryEvidence.create({
      data: {
        ...scope,
        repoFullName: "fixture/repo",
        repoUrl: "https://github.com/fixture/repo",
        detectedSignals: {
          scanStatus: "complete",
          provenance: { source: "github_rest", commitSha, treeSha },
          qualityFlags: [
            {
              kind: "trivial_implementation",
              files: [{ ...file, raw: privateText }],
            },
          ],
        },
        qualityScore: 0,
      },
    });
    const current = await makeScore(
      owner.id,
      run.id,
      70,
      new Date("2026-11-28"),
      {
        scoringVersion: 2,
        provenance: {
          githubSnapshotId: snapshot.id,
          repositoryEvidenceIds: [repo.id],
        },
      },
    );
    const latest = await browse()
      .get(evidencePath)
      .query({ scoreId: current.id })
      .set(headers("quality"))
      .expect(200);
    const evidence = CandidateReportEvidenceSchema.parse(latest.body.data);
    expect(evidence.repositoryEvidences[0].qualityFlags).toEqual([
      { kind: "trivial_implementation", files: [file] },
    ]);
    expect(evidence.repositoryQualityExclusions).toEqual([
      {
        repoFullName: "fixture/starter",
        reason: "starter_template",
        provenance: { commitSha, files: [file] },
      },
      {
        repoFullName: "fixture/copied",
        reason: "duplicate_tree",
        duplicateOf: "fixture/repo",
        provenance: { commitSha, treeSha },
      },
    ]);
    expect(JSON.stringify(latest.body)).not.toContain(privateText);
    const historical = await browse()
      .get(evidencePath)
      .query({ scoreId: legacy.id })
      .set(headers("quality"))
      .expect(200);
    expect(historical.body.data.repositoryQualityExclusions).toBeUndefined();
    await browse()
      .get(evidencePath)
      .query({ scoreId: current.id })
      .set(headers("other"))
      .expect(404);
  });

  it("returns stored scores and changes, scoped provenance, coverage and advisory findings", async () => {
    const owner = await candidate("report");
    const other = await candidate("other");
    const priorRun = await makeRun(owner.id);
    const run = await makeRun(owner.id);
    const foreignRun = await makeRun(other.id);
    const scoring = { scoringVersion: 1, scoringRuleVersion: 1 };
    const prior = await makeScore(
      owner.id,
      priorRun.id,
      65,
      new Date("2026-11-15"),
      scoring,
    );
    const snapshot = await prisma.platformSnapshot.create({
      data: {
        candidateProfileId: owner.id,
        collectionRunId: run.id,
        platform: "leetcode",
        collectionMethod: "manual_entry",
        rawPayload: { secret: privateText },
        normalizedMetrics: {
          handle: privateText,
          problemsSolved: 12,
          nested: { secret: privateText },
        },
        trustWeight: 0,
      },
    });
    const repo = await prisma.repositoryEvidence.create({
      data: {
        candidateProfileId: owner.id,
        collectionRunId: run.id,
        repoFullName: "fixture/repo",
        repoUrl: `https://github.com/fixture/repo?secret=${privateText}`,
        description: privateText,
        detectedSignals: {
          scanStatus: "partial",
          commitCountIsLowerBound: true,
          rawReadme: privateText,
          codeSample: [file],
          provenance: {
            source: "github_rest",
            commitSha,
            treeSha,
            files: [
              {
                ...file,
                signal: "api_routes",
                basis: "file_contents",
                readmeText: privateText,
              },
            ],
          },
        },
        qualityScore: 35,
      },
    });
    const foreign = await prisma.repositoryEvidence.create({
      data: {
        candidateProfileId: other.id,
        collectionRunId: foreignRun.id,
        repoFullName: "foreign/repo",
        repoUrl: "https://github.com/foreign/repo",
        detectedSignals: {},
        qualityScore: 0,
      },
    });
    const oldRepo = await prisma.repositoryEvidence.create({
      data: {
        candidateProfileId: owner.id,
        collectionRunId: priorRun.id,
        repoFullName: "past/repo",
        repoUrl: "https://github.com/past/repo",
        detectedSignals: {},
        qualityScore: 0,
      },
    });
    const deployment = await prisma.deploymentVerification.create({
      data: {
        candidateProfileId: owner.id,
        collectionRunId: run.id,
        url: "https://projects.example.test/work?secret=hidden#private",
        verifiedAt: new Date(Date.now() - 8 * 86_400_000),
        isReachable: true,
        httpStatus: 200,
        hasSsl: true,
      },
    });
    const unavailable = await prisma.deploymentVerification.create({
      data: {
        candidateProfileId: owner.id,
        collectionRunId: run.id,
        url: "https://projects.example.test/down",
        isReachable: false,
        hasSsl: false,
      },
    });
    const score = await makeScore(
      owner.id,
      run.id,
      80,
      new Date("2026-11-28"),
      {
        ...scoring,
        missingRequiredComponents: ["databaseEvidence"],
        provenance: {
          githubSnapshotId: null,
          coding: [
            {
              platform: "leetcode",
              source: "self_reported",
              snapshotId: snapshot.id,
            },
          ],
          repositoryEvidenceIds: [repo.id, foreign.id, oldRepo.id],
          deploymentVerificationIds: [deployment.id, unavailable.id],
        },
        feedbackEvidence: {
          dataTrust: { verifiedOwnershipPlatforms: ["leetcode"] },
          components: [
            { key: "apiProjects", status: "observed", isLowerBound: true },
            { key: "databaseEvidence", status: "missing", isLowerBound: false },
          ],
          missingPlatforms: ["github"],
          platformShortfall: 1,
          repositoryShortfall: 0,
          coding: [
            {
              platform: "leetcode",
              source: "self_reported",
              problemsSolved: 12,
            },
          ],
          raw: privateText,
        },
      },
    );
    const current = await prisma.candidateScore.update({
      where: { id: score.id },
      data: {
        evidenceSummary: {
          ...(score.evidenceSummary as object),
          difference: {
            priorScoreId: prior.id,
            currentScoreId: score.id,
            overallScoreDelta: 99,
            dataTrustScoreDelta: 0,
            components: [],
          },
        },
      },
    });
    await prisma.feedbackReport.create({
      data: {
        candidateProfileId: owner.id,
        candidateScoreId: score.id,
        role: "backend",
        summary: "API route evidence",
        strengths: [],
        gaps: [],
        actionPlan: [],
        groundingCitations: [],
        modelVersion: "openai:test:prompt-v1:schema-v1",
      },
    });
    const advisory = {
      repositoryEvidenceId: repo.id,
      commitSha,
      treeSha,
      filesAnalyzed: 1,
      source: "deterministic",
      modelVersion: "deterministic-code-sample-v1",
      findings: [
        {
          category: "implementation",
          detail: "API routes were observed.",
          file,
        },
      ],
    };
    await prisma.collectionRun.update({
      where: { id: run.id },
      data: {
        metadata: {
          codeAnalysisReports: [
            advisory,
            { ...advisory, repositoryEvidenceId: foreign.id },
            {
              ...advisory,
              findings: [
                { ...advisory.findings[0], file: { ...file, path: "fake.ts" } },
              ],
            },
          ],
        },
      },
    });

    const response = await browse()
      .get(reportPath)
      .set(headers("report"))
      .expect(200);
    const report = CandidateReportSchema.parse(response.body.data);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(report.latestScore).toMatchObject({
      id: score.id,
      role: "backend",
      overallScore: 80,
      readiness: "Ready",
      dataTrustScore: 0.75,
      componentBreakdown: [
        expect.objectContaining({
          status: "observed",
          isLowerBound: true,
          rawScore: 80,
        }),
        expect.objectContaining({ status: "missing", rawScore: null }),
      ],
    });
    expect(report.difference).toMatchObject({
      priorScoreId: prior.id,
      overallScoreDelta: 15,
    });
    expect(report.history.map(({ id }) => id)).toEqual([score.id, prior.id]);
    expect(report.feedbackReport).toMatchObject({
      source: "openai",
      advisory: true,
    });
    expect(report.codeAnalysisReports).toEqual([
      { ...advisory, advisory: true },
    ]);
    expect(report.evidence.evidenceTrust).toMatchObject({
      provenance: ["fetched", "self_reported"],
      hasStaleEvidence: true,
      staleWarnings: [{ kind: "deployment", thresholdDays: 7 }],
      hasUnavailableEvidence: true,
      hasVerifiedDeploymentReachability: true,
    });
    expect(report.evidence.verifiedOwnershipPlatforms).toEqual([]);
    expect(report.evidence.ownershipAttributionKnown).toBe(false);
    expect(report.evidence.platformSnapshots).toMatchObject([
      {
        id: snapshot.id,
        origin: "self_reported",
        evidenceTrust: { provenance: "self_reported", freshness: null },
        metrics: { problemsSolved: 12 },
      },
    ]);
    expect(report.evidence.repositoryEvidences).toMatchObject([
      {
        id: repo.id,
        status: "partial",
        provenance: { commitSha, files: [file] },
      },
    ]);
    expect(report.evidence.deploymentVerifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: "https://projects.example.test/work",
          status: "verified_reachability",
          evidenceTrust: {
            provenance: "fetched",
            freshness: "stale",
            staleWarning: { kind: "deployment", thresholdDays: 7 },
          },
        }),
        expect.objectContaining({ status: "unavailable" }),
      ]),
    );
    expect(response.text).not.toContain(privateText);
    expect(response.text).not.toContain(foreign.id);
    expect(response.text).not.toContain("past/repo");
    const evidence = await browse()
      .get(evidencePath)
      .set(headers("report"))
      .expect(200);
    expect(CandidateReportEvidenceSchema.parse(evidence.body.data)).toEqual(
      report.evidence,
    );
    expect(
      await prisma.candidateScore.findUnique({ where: { id: current.id } }),
    ).toEqual(current);
    expect(
      (
        await browse()
          .get(reportPath)
          .query({ scoreId: prior.id })
          .set(headers("report"))
          .expect(200)
      ).body.data.latestScore.id,
    ).toBe(prior.id);
    for (const path of [reportPath, evidencePath])
      await browse()
        .get(path)
        .query({ scoreId: score.id })
        .set(headers("other"))
        .expect(404);
  });

  it("serializes only compatible changes and keeps ineligible snapshots visible", async () => {
    const label = "history";
    const owner = await candidate(label);
    const other = await candidate("other");
    const config = {
      scoringVersion: 1,
      scoringRuleVersion: 1,
      scoringRuleHash: "test-rule",
    };
    const at = (day: number) => new Date(Date.UTC(2026, 10, day, 12));
    async function save(
      day: number,
      overallScore: number,
      summary: object = config,
    ) {
      const run = await makeRun(owner.id);
      return makeScore(owner.id, run.id, overallScore, at(day), summary);
    }
    const oldest = await save(0, 5, {});
    const legacy = await save(1, 10, {});
    const prior = await save(2, 0, {
      ...config,
      feedbackEvidence: {
        dataTrust: { score: null, verifiedOwnershipPlatforms: [] },
      },
    });
    const wrongRuleHash = await save(3, 48, {
      ...config,
      scoringRuleHash: "different-rule",
    });
    const wrongScorer = await save(4, 55, { ...config, scoringVersion: 2 });
    const wrongRule = await save(5, 60, { ...config, scoringRuleVersion: 2 });
    const wrongComponents = await save(6, 64);
    const insufficient = await save(7, 0);
    const wrongRole = await save(8, 70);
    const selected = await save(9, 80);
    const otherRun = await makeRun(other.id);
    const foreign = await makeScore(other.id, otherRun.id, 90, at(10), config);
    // A row linked to someone else's collection must also stay outside the report.
    const unownedRun = await makeScore(
      owner.id,
      otherRun.id,
      91,
      at(11),
      config,
    );
    await Promise.all([
      prisma.candidateScore.update({
        where: { id: wrongComponents.id },
        data: { componentBreakdown: [] },
      }),
      prisma.candidateScore.update({
        where: { id: insufficient.id },
        data: { isInsufficientData: true },
      }),
      prisma.candidateScore.update({
        where: { id: wrongRole.id },
        data: { role: "frontend" },
      }),
    ]);
    const read = (scoreId?: string) =>
      browse()
        .get(reportPath)
        .query(scoreId ? { scoreId } : {})
        .set(headers(label));

    const { body } = await read().expect(200);
    const report = CandidateReportSchema.parse(body.data);
    expect(
      report.history.map(({ id, comparison }) => [id, comparison?.status]),
    ).toEqual([
      [selected.id, "selected"],
      [insufficient.id, "insufficient_data"],
      [wrongComponents.id, "incompatible"],
      [wrongRule.id, "incompatible"],
      [wrongScorer.id, "incompatible"],
      [wrongRuleHash.id, "incompatible"],
      [prior.id, "comparable"],
      [legacy.id, "unknown_configuration"],
      [oldest.id, "unknown_configuration"],
    ]);
    expect(body.data.history[1]).toMatchObject({
      scoredAt: at(7).toISOString(),
      overallScore: null,
      readiness: "Insufficient Data",
    });
    expect(
      body.data.history.find(({ id }: { id: string }) => id === prior.id),
    ).toMatchObject({
      scoredAt: at(2).toISOString(),
      overallScore: 0,
      readiness: "Trainable",
      comparison: {
        difference: {
          priorScoreId: prior.id,
          currentScoreId: selected.id,
          overallScoreDelta: 80,
          dataTrustScoreDelta: null,
          components: [
            { key: "apiProjects", rawScoreDelta: 80, weightedScoreDelta: 80 },
            {
              key: "databaseEvidence",
              rawScoreDelta: null,
              weightedScoreDelta: null,
            },
          ],
        },
      },
    });
    expect(
      report.history.find(({ id }) => id === prior.id)?.comparison,
    ).toEqual({
      status: "comparable",
      difference: report.difference,
    });
    expect(JSON.stringify(body)).not.toContain(privateText);

    const historical = CandidateReportSchema.parse(
      (await read(prior.id).expect(200)).body.data,
    );
    expect(historical.history.map(({ id }) => id)).toEqual([
      prior.id,
      legacy.id,
      oldest.id,
    ]);
    expect(historical.difference).toBeNull();
    const legacyReport = CandidateReportSchema.parse(
      (await read(legacy.id).expect(200)).body.data,
    );
    expect(legacyReport.difference).toBeNull();
    expect(legacyReport.history[1]?.comparison).toEqual({
      status: "unknown_configuration",
    });
    const incomplete = CandidateReportSchema.parse(
      (await read(insufficient.id).expect(200)).body.data,
    );
    expect(incomplete.difference).toBeNull();
    expect(
      incomplete.history.find(({ id }) => id === prior.id)?.comparison,
    ).toEqual({ status: "selected_insufficient_data" });
    await read(foreign.id).expect(404);
    await read(unownedRun.id).expect(404);
  });

  it("keeps historical selections in the bounded window and validates recorded comparisons beyond it", async () => {
    const label = "history-window";
    const owner = await candidate(label);
    const metadata = { scoringVersion: 1, scoringRuleVersion: 1 };
    const at = (day: number) => new Date(Date.UTC(2026, 10, day, 12));
    const priorRun = await makeRun(owner.id);
    const prior = await makeScore(owner.id, priorRun.id, 60, at(1), metadata);
    const selectedRun = await makeRun(owner.id);
    const selected = await makeScore(
      owner.id,
      selectedRun.id,
      80,
      at(22),
      metadata,
    );
    const run = await makeRun(owner.id);
    await prisma.candidateScore.createMany({
      data: Array.from({ length: 20 }, (_, index) => ({
        candidateProfileId: owner.id,
        collectionRunId: run.id,
        role: selected.role,
        confidenceLevel: selected.confidenceLevel,
        dataTrustScore: 0,
        overallScore: 35,
        scoredAt: at(index + 2),
        componentBreakdown: [],
        evidenceSummary: { ...metadata, scoringVersion: 2 },
      })),
    });
    await prisma.candidateScore.update({
      where: { id: selected.id },
      data: {
        evidenceSummary: {
          ...metadata,
          difference: {
            priorScoreId: prior.id,
            currentScoreId: selected.id,
            overallScoreDelta: -31,
            dataTrustScoreDelta: 0,
            components: [],
          },
        },
      },
    });
    const read = (scoreId?: string) =>
      browse()
        .get(reportPath)
        .query(scoreId ? { scoreId } : {})
        .set(headers(label));

    const latest = CandidateReportSchema.parse(
      (await read().expect(200)).body.data,
    );
    expect(latest.history).toHaveLength(20);
    expect(latest.comparisonBaseline).toMatchObject({
      id: prior.id,
      scoringVersion: 1,
      scoringRuleVersion: 1,
      scoredAt: at(1).toISOString(),
    });
    expect(latest.history.some(({ id }) => id === prior.id)).toBe(false);
    expect(latest.difference).toMatchObject({
      priorScoreId: prior.id,
      overallScoreDelta: 20,
    });

    const historical = CandidateReportSchema.parse(
      (await read(prior.id).expect(200)).body.data,
    );
    expect(historical.history).toMatchObject([
      { id: prior.id, comparison: { status: "selected" } },
    ]);

    await prisma.candidateScore.update({
      where: { id: prior.id },
      data: { evidenceSummary: { ...metadata, scoringRuleVersion: 2 } },
    });
    const changed = CandidateReportSchema.parse(
      (await read().expect(200)).body.data,
    );
    expect(changed.difference).toBeNull();
  });

  it("enforces authentication, candidate role and request ownership on both endpoints", async () => {
    for (const path of [reportPath, evidencePath]) {
      await browse().get(path).expect(401);
      await browse().get(path).set(headers("reviewer")).expect(403);
      await browse()
        .get(path)
        .query({ candidateProfileId: "someone-else" })
        .set(headers("empty"))
        .expect(400);
    }
    const empty = await browse()
      .get(reportPath)
      .set(headers("empty"))
      .expect(200);
    expect(empty.body.data).toMatchObject({
      latestScore: null,
      history: [],
      codeAnalysisReports: [],
      feedbackReport: null,
    });
  });

  it("allows only the owner to read a historical export source after consent withdrawal", async () => {
    const owner = await candidate("export");
    const reviewer = await prisma.recruiterProfile.findFirstOrThrow({
      where: { user: { clerkUserId: accountId("reviewer") } },
    });
    const run = await makeRun(owner.id);
    const historical = await makeScore(
      owner.id,
      run.id,
      54,
      new Date("2026-11-12"),
    );
    await makeScore(
      owner.id,
      (await makeRun(owner.id)).id,
      81,
      new Date("2026-11-18"),
      { scoringVersion: 2, scoringRuleVersion: 1 },
    );
    const notes = "Recruiter-only interview notes";
    await prisma.jobPosting.create({
      data: {
        recruiterProfileId: reviewer.id,
        title: "Backend role",
        description: "Backend job",
        targetRole: "backend",
        pipelineEntries: {
          create: {
            candidateProfileId: owner.id,
            candidateScoreId: historical.id,
            notes,
          },
        },
      },
    });
    const read = () =>
      browse().get(reportPath).query({ scoreId: historical.id });
    await read().expect(401);
    await consent("export", "recruiter_discovery").expect(200);
    await read().set(headers("reviewer")).expect(403);
    await read().set(headers("other")).expect(404);
    await consent("export", "data_collection").expect(200);
    const before = await read().set(headers("export")).expect(200);
    await consent("export", "data_collection", false).expect(200);
    await consent("export", "recruiter_discovery", false).expect(200);
    const after = await read().set(headers("export")).expect(200);
    expect(after.headers["cache-control"]).toBe("no-store");
    expect(after.body.data).toEqual({
      ...before.body.data,
      assessmentWithheldReason: expect.stringContaining("consent"),
    });
    expect(after.body.data.latestScore).toMatchObject({
      id: historical.id,
      scoredAt: historical.scoredAt.toISOString(),
      overallScore: 54,
    });
    expect(after.body.data.latestScore).not.toHaveProperty("scoringVersion");
    expect(after.body.data.latestScore).not.toHaveProperty(
      "scoringRuleVersion",
    );
    expect(after.body.data.history.map(({ id }: { id: string }) => id)).toEqual(
      [historical.id],
    );
    expect(after.text).not.toContain(notes);
  });
});

describe("public scorecards", () => {
  it("requires explicit sharing consent, stores only a token hash and pins approved score fields", async () => {
    const owner = await candidate("share");
    const run = await makeRun(owner.id);
    const score = await makeScore(
      owner.id,
      run.id,
      76,
      new Date("2026-11-20"),
      { secret: privateText },
      true,
    );
    await share("share").expect(403);
    await consent("share", "scorecard_sharing").expect(200);
    await consent("share", "data_collection").expect(200);
    await consent("other", "scorecard_sharing").expect(200);
    await share("other", { scoreId: score.id }).expect(404);
    const link = ScorecardShareSchema.parse(
      (await share("share", { expiresInSeconds: 60 }).expect(201)).body.data,
    );
    expect(
      (
        await prisma.scorecardShare.findUniqueOrThrow({
          where: { candidateProfileId: owner.id },
        })
      ).tokenHash,
    ).toBe(createHash("sha256").update(link.token).digest("hex"));
    await makeScore(
      owner.id,
      (await makeRun(owner.id)).id,
      90,
      new Date("2026-11-28"),
      {},
      true,
    );
    const publicResponse = await browse().get(link.path).expect(200);
    expect(publicResponse.body.data).toEqual(
      PublicScorecardSchema.parse(publicResponse.body.data),
    );
    expect(publicResponse.body.data).toMatchObject({
      role: "backend",
      overallScore: 76,
      expiresAt: link.expiresAt,
    });
    expect(publicResponse.headers["referrer-policy"]).toBe("no-referrer");
    expect(publicResponse.headers["cache-control"]).toBe("no-store");
    for (const value of [
      privateText,
      owner.id,
      score.id,
      link.token,
      "componentBreakdown",
      "feedbackReport",
      "resume",
    ])
      expect(publicResponse.text).not.toContain(value);
    const next = ScorecardShareSchema.parse(
      (await share("share").expect(201)).body.data,
    );
    expect(next.token).not.toBe(link.token);
    await browse().get(link.path).expect(404);
    await browse().delete(sharePath).set(headers("other")).expect(204);
    await browse().get(next.path).expect(200);
    await browse().delete(sharePath).set(headers("share")).expect(204);
    await browse().get(next.path).expect(404);
  });

  it("reports active link metadata only to the owner and clears it after consent withdrawal", async () => {
    const label = "expiry";
    const owner = await candidate(label);
    const score = await makeScore(
      owner.id,
      (await makeRun(owner.id)).id,
      77,
      new Date("2026-11-20"),
      {},
      true,
    );
    const status = (user: string) => browse().get(sharePath).set(headers(user));
    await browse().get(sharePath).expect(401);
    await status("reviewer").expect(403);
    await consent(label, "scorecard_sharing").expect(200);
    await consent(label, "data_collection").expect(200);
    const link = ScorecardShareSchema.parse(
      (await share(label, { scoreId: score.id }).expect(201)).body.data,
    );
    const own = await status(label).expect(200);
    expect(own.headers["cache-control"]).toBe("no-store");
    expect(ScorecardShareStatusSchema.parse(own.body.data)).toEqual({
      activeLink: { scoreId: score.id, expiresAt: link.expiresAt },
    });
    expect(own.body.data).toEqual({
      activeLink: { scoreId: score.id, expiresAt: link.expiresAt },
    });
    expect(own.text).not.toContain(link.token);
    expect((await status("other").expect(200)).body.data).toEqual({
      activeLink: null,
    });
    await consent(label, "scorecard_sharing", false).expect(200);
    expect((await status(label).expect(200)).body.data).toEqual({
      activeLink: null,
    });
    await browse().get(link.path).expect(404);
  });

  it("preserves unavailable trust and observed zero across private reports and public scorecards", async () => {
    const label = "expiry";
    const owner = await candidate(label);
    const score = await makeScore(
      owner.id,
      (await makeRun(owner.id)).id,
      0,
      new Date("2026-11-22"),
      {
        feedbackEvidence: {
          readyThreshold: 74,
          dataTrust: { verifiedOwnershipPlatforms: [], score: null },
        },
      },
      true,
    );
    const result = await browse()
      .get("/api/v1/report")
      .query({ scoreId: score.id })
      .set(headers(label))
      .expect(200);
    expect(result.body.data.latestScore).toMatchObject({
      overallScore: 0,
      dataTrustScore: null,
    });
    expect(result.body.data.latestScore.explanation).toEqual({
      readyThreshold: 74,
    });
    await consent(label, "scorecard_sharing").expect(200);
    await consent(label, "data_collection").expect(200);
    const link = ScorecardShareSchema.parse(
      (await share(label, { scoreId: score.id }).expect(201)).body.data,
    );
    expect((await browse().get(link.path).expect(200)).body.data).toMatchObject(
      { overallScore: 0, dataTrustScore: null },
    );
    await browse().delete(sharePath).set(headers(label)).expect(204);
  });

  it("returns the same not-found response for expired, malformed, guessed and withdrawn links", async () => {
    const owner = await candidate("expiry");
    await makeScore(
      owner.id,
      (await makeRun(owner.id)).id,
      70,
      new Date("2026-11-20"),
      {},
      true,
    );
    await consent("expiry", "scorecard_sharing").expect(200);
    await consent("expiry", "data_collection").expect(200);
    await share("expiry", { expiresInSeconds: 0 }).expect(400);
    const expired = ScorecardShareSchema.parse(
      (await share("expiry").expect(201)).body.data,
    );
    await prisma.scorecardShare.update({
      where: { candidateProfileId: owner.id },
      data: { expiresAt: new Date(0) },
    });
    for (const url of [
      expired.path,
      "/api/v1/public/scorecards/",
      "/api/v1/public/scorecards/%ZZ",
      "/api/v1/public/scorecards/not-a-token",
      `/api/v1/public/scorecards/${randomBytes(32).toString("base64url")}`,
    ]) {
      const response = await browse().get(url).expect(404);
      expect(response.body.error).toMatchObject({
        code: "NOT_FOUND",
        message: "Scorecard not found",
      });
    }
    const active = ScorecardShareSchema.parse(
      (await share("expiry").expect(201)).body.data,
    );
    await consent("expiry", "scorecard_sharing", false).expect(200);
    await browse().get(active.path).expect(404);
    await consent("expiry", "scorecard_sharing").expect(200);
    await consent("expiry", "data_collection").expect(200);
    await browse().get(active.path).expect(404);
  });
});

describe("private candidate resumes", () => {
  it.each([true, false])(
    "validates and retrieves a PDF with object streams set to %s",
    async (useObjectStreams) => {
      const bytes = await makePdf(useObjectStreams);
      const created = await upload("resume", bytes).expect(201);
      expect(created.body.data).toMatchObject({
        id: expect.stringMatching(/^[\da-f-]{36}$/),
        sizeBytes: bytes.length,
      });
      expect(created.text).not.toContain("My Resume.pdf");
      const response = await download(resumePath, "resume").expect(200);
      expect(response.body).toEqual(bytes);
      expect(response.headers["content-disposition"]).toBe(
        'attachment; filename="resume.pdf"',
      );
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["cache-control"]).toBe("no-store");
      await browse().get(resumePath).expect(401);
      await browse().get(resumePath).set(headers("other")).expect(404);
      await browse().get(resumePath).set(headers("reviewer")).expect(403);
    },
  );

  it("rejects an invalid MIME type, malformed PDFs, active content, unsafe filenames and oversized uploads", async () => {
    const bytes = await makePdf();
    await upload("private", bytes, "application/octet-stream").expect(415);
    await upload(
      "private",
      Buffer.from("%PDF-1.7\nfake\nstartxref\n12\n%%EOF\n"),
    ).expect(400);
    await upload(
      "private",
      Buffer.concat([bytes, Buffer.from("trailing executable data")]),
    ).expect(400);
    await upload("private", await makePdf(true, true)).expect(400);
    for (const filename of [
      "../resume.pdf",
      "files\\resume.pdf",
      "%2e%2e%2fresume.pdf",
      "resume.exe",
    ])
      await upload("private", bytes, "application/pdf", filename).expect(400);
    vi.stubEnv("RESUME_MAX_BYTES", String(bytes.length - 1));
    await upload("private", bytes).expect(413);
    await browse().get(resumePath).set(headers("private")).expect(404);
  });

  it("restricts recruiter downloads to open job pipelines with active independent resume consent", async () => {
    const owner = await candidate("resume");
    const reviewer = await prisma.recruiterProfile.findFirstOrThrow({
      where: { user: { clerkUserId: accountId("reviewer") } },
    });
    const job = await prisma.jobPosting.create({
      data: {
        recruiterProfileId: reviewer.id,
        title: "Role",
        description: "Job",
        targetRole: "backend",
        status: "open",
        pipelineEntries: { create: { candidateProfileId: owner.id } },
      },
    });
    const bytes = await makePdf();
    await upload("resume", bytes).expect(201);
    await consent("resume", "recruiter_discovery").expect(200);
    await browse()
      .get(recruiterPath(owner.id))
      .set(headers("reviewer"))
      .expect(404);
    await consent("resume", "resume_sharing").expect(200);
    await browse().get(recruiterPath(owner.id)).expect(401);
    await browse()
      .get(recruiterPath(owner.id))
      .set(headers("other"))
      .expect(403);
    await browse()
      .get(recruiterPath(owner.id))
      .set(headers("unrelated"))
      .expect(404);
    expect(
      (await download(recruiterPath(owner.id), "reviewer").expect(200)).body,
    ).toEqual(bytes);
    await consent("resume", "resume_sharing", false).expect(200);
    await browse()
      .get(recruiterPath(owner.id))
      .set(headers("reviewer"))
      .expect(404);
    await consent("resume", "resume_sharing").expect(200);
    await prisma.jobPosting.update({
      where: { id: job.id },
      data: { status: "closed" },
    });
    await browse()
      .get(recruiterPath(owner.id))
      .set(headers("reviewer"))
      .expect(404);
    await download(resumePath, "resume").expect(200);
  });

  it("returns only owned resume presence and the upload limit without downloading the file", async () => {
    const status = `${resumePath}/status`;
    const read = (label: string) => browse().get(status).set(headers(label));
    vi.stubEnv("RESUME_MAX_BYTES", "4096");
    await browse().get(status).expect(401);
    await read("reviewer").expect(403);
    await browse().delete(resumePath).set(headers("delete")).expect(204);
    expect((await read("delete").expect(200)).body.data).toEqual({
      hasResume: false,
      maxBytes: 4096,
    });
    await upload("delete", await makePdf()).expect(201);
    const present = await read("delete").expect(200);
    expect(present.headers["cache-control"]).toBe("no-store");
    expect(present.body.data).toEqual({ hasResume: true, maxBytes: 4096 });
    expect((await read("other").expect(200)).body.data.hasResume).toBe(false);
    await browse().delete(resumePath).set(headers("delete")).expect(204);
    expect((await read("delete").expect(200)).body.data.hasResume).toBe(false);
  });

  it("deletes bytes and removes access when a resume or its candidate profile is deleted", async () => {
    const owner = await candidate("delete");
    const bytes = await makePdf();
    await upload("delete", bytes).expect(201);
    await browse().delete(resumePath).set(headers("delete")).expect(204);
    await browse().get(resumePath).set(headers("delete")).expect(404);
    expect(
      await prisma.candidateResume.findUnique({
        where: { candidateProfileId: owner.id },
      }),
    ).toBeNull();
    await upload("delete", bytes).expect(201);
    await browse()
      .delete("/api/v1/candidate/profile")
      .set(headers("delete"))
      .expect(200);
    expect(
      await prisma.candidateResume.findUnique({
        where: { candidateProfileId: owner.id },
      }),
    ).toBeNull();
  });

  it("keeps existing snapshots and the scores for equivalent inputs unchanged by a resume", async () => {
    const owner = await candidate("unchanged");
    await consent("unchanged", "data_collection").expect(200);
    async function assess() {
      const run = await makeRun(owner.id);
      await prisma.repositoryEvidence.create({
        data: {
          candidateProfileId: owner.id,
          collectionRunId: run.id,
          repoFullName: "fixture/implementation",
          repoUrl: "https://github.com/fixture/implementation",
          qualityScore: 70,
          detectedSignals: {
            signals: ["api_routes", "database_schema", "unit_tests"],
            scanStatus: "complete",
            provenance: { treeSha },
          },
        },
      });
      return scoreCollectionRun(prisma, owner.id, run.id);
    }
    const first = await assess();
    expect(first.overallScore).toBeGreaterThan(0);
    expect(first.isInsufficientData).toBe(false);
    await upload("unchanged", await makePdf()).expect(201);
    const second = await assess();
    expect(second).toMatchObject({
      overallScore: first.overallScore,
      componentBreakdown: first.componentBreakdown,
      dataTrustScore: first.dataTrustScore,
      evidenceSummary: { readiness: first.evidenceSummary.readiness },
    });
    expect(
      await scoreCollectionRun(prisma, owner.id, first.collectionRunId),
    ).toEqual(first);
  });
});

it("downloads a lightweight owner-only PDF for a stored assessment", async () => {
  const label = "pdf";
  const owner = await candidate(label);
  const run = await makeRun(owner.id);
  const score = await makeScore(
    owner.id,
    run.id,
    78,
    new Date("2026-12-02T12:00:00Z"),
    {
      scoringVersion: 1,
      scoringRuleVersion: 2,
    },
    true,
  );
  await consent(label, "data_collection").expect(200);
  const path = `${reportPath}/assessment.pdf?scoreId=${score.id}&role=backend`;
  const result = await download(path, label).expect(200);
  expect(result.headers["content-type"]).toBe("application/pdf");
  expect(result.headers["content-disposition"]).toContain(
    "devrank-assessment.pdf",
  );
  expect(result.headers["cache-control"]).toBe("no-store");
  expect(result.headers["x-content-type-options"]).toBe("nosniff");
  const pdf = await PDFDocument.load(result.body);
  expect(pdf.getTitle()).toBe("DevRank Developer Assessment");
  expect(pdf.getPageCount()).toBeGreaterThan(0);
  expect(result.body.length).toBeLessThan(32_000);
  await browse().get(path).expect(401);
  await download(path, "empty").expect(404);
  await download(path, "reviewer").expect(403);
  await download(path.replace("backend", "frontend"), label).expect(404);
  await download(`${reportPath}/assessment.pdf`, "empty").expect(404);

  const { body } = await browse()
    .get(path.replace("/assessment.pdf", ""))
    .set(headers(label))
    .expect(200);
  const report = CandidateReportSchema.parse(body.data);
  const drawText = vi.spyOn(PDFPage.prototype, "drawText");
  try {
    const longName = "Jose\u0301 李 🚀 " + "W".repeat(2400);
    const longPdf = await PDFDocument.load(
      await createAssessmentPdf(report, longName),
    );
    const rendered = drawText.mock.calls.map(([line]) => line).join("\n");
    expect(longPdf.getPageCount()).toBeGreaterThan(1);
    expect(rendered).toContain("José [U+674E] [U+1F680]");
    expect(rendered).toContain("Developer Score: 78 / 100");
    expect(rendered).toContain("Evaluation date: 2026-12-02 (UTC)");
    expect(rendered).toContain("scoring v1 / rule v2");
    expect(rendered).not.toContain(privateText);
    for (const [line, options] of drawText.mock.calls) {
      expect(
        options!.font!.widthOfTextAtSize(line, options!.size!),
      ).toBeLessThanOrEqual(499);
      expect(options!.y).toBeGreaterThanOrEqual(34);
    }
  } finally {
    drawText.mockRestore();
  }
});

it("projects only account-owned dashboard activity and matching cached platform observations", async () => {
  const label = "dashboard";
  const owner = await candidate(label);
  const at = new Date("2026-12-02T12:00:00Z");
  const observedAt = new Date("2026-12-03T12:00:00Z");
  const run = await prisma.collectionRun.create({
    data: {
      candidateProfileId: owner.id,
      status: "failed",
      startedAt: at,
      completedAt: observedAt,
      errorMessage: privateText,
      metadata: { internal: privateText },
    },
  });
  await prisma.platformAccount.create({
    data: {
      candidateProfileId: owner.id,
      platform: "github",
      handle: "DashboardExample",
      verificationToken: privateText,
      createdAt: at,
    },
  });
  await prisma.platformSnapshot.createMany({
    data: [
      {
        handle: "dashboardexample",
        repos: 0,
        time: observedAt,
        method: "auto_fetched",
      },
      {
        handle: "dashboardexample",
        repos: 901,
        time: new Date("2026-12-05T00:00:00Z"),
        method: "manual_entry",
      },
      {
        handle: "old-handle",
        repos: 902,
        time: new Date("2026-12-06T00:00:00Z"),
        method: "auto_fetched",
      },
    ].map(({ handle, repos, time, method }) => ({
      candidateProfileId: owner.id,
      collectionRunId: run.id,
      platform: "github",
      collectionMethod: method as "auto_fetched" | "manual_entry",
      rawPayload: { privateText },
      normalizedMetrics: { handle, publicRepositoryCount: repos },
      trustWeight: 1,
      fetchedAt: time,
    })),
  });
  await prisma.auditLog.createMany({
    data: [
      {
        entityId: owner.id,
        entityType: "CandidateProfile",
        action: "candidate.professional_profile_published",
      },
      {
        entityId: "platform",
        entityType: "PlatformAccount",
        action: "candidate.platform_verified",
      },
      {
        entityId: "hiring",
        entityType: "PipelineEntry",
        action: "recruiter.private_evaluation",
      },
    ].map((entry) => ({
      ...entry,
      actorUserId: owner.userId,
      metadata: { platform: "github", privateText },
      createdAt: observedAt,
    })),
  });
  await prisma.notification.createMany({
    data: [
      {
        userId: owner.userId,
        eventKey: "ticketStaffReply:local",
        category: "support",
      },
      {
        userId: owner.userId,
        eventKey: "pipelineUpdated:local",
        category: "recruitment",
      },
      {
        userId: (await candidate("other")).userId,
        eventKey: "ticketStatusChanged:other",
        category: "support",
      },
    ].map(({ category, ...notice }) => ({
      ...notice,
      category: category as "support" | "recruitment",
      title: privateText,
      message: privateText,
      destination: "/contact/tickets",
      createdAt: observedAt,
    })),
  });
  const endpoint = "/api/v1/candidate/dashboard";
  await browse().get(endpoint).expect(401);
  await browse().get(endpoint).set(headers("reviewer")).expect(403);
  const result = await browse().get(endpoint).set(headers(label)).expect(200);
  expect(result.headers["cache-control"]).toBe("no-store");
  expect(result.body.data.profile.completeness.percentage).toBeGreaterThan(0);
  expect(result.body.data.observations).toEqual([
    {
      platform: "github",
      handle: "DashboardExample",
      fetchedAt: observedAt.toISOString(),
      metrics: { publicRepositoryCount: 0 },
    },
  ]);
  expect(
    result.body.data.activity.map(({ kind }: { kind: string }) => kind).sort(),
  ).toEqual([
    "evaluation_failed",
    "evaluation_started",
    "platform_verified",
    "profile_published",
    "support_reply",
  ]);
  expect(result.text).not.toContain(privateText);
  const unrelated = await browse()
    .get(endpoint)
    .query({ candidateProfileId: owner.id })
    .set(headers("other"))
    .expect(200);
  expect(unrelated.body.data.observations).toEqual([]);
  expect(
    unrelated.body.data.activity.map(({ kind }: { kind: string }) => kind),
  ).toEqual(["support_status"]);
});
