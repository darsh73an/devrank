import { Webhook } from "svix";
import { createWebhooksRouter } from "../src/routes/webhooks";
import Redis from "ioredis";
import { streamPersonalData } from "../src/services/personalData";
import { seedScoringRules } from "../prisma/seed";
import { scoreCollectionRun } from "../../worker/src/scoring/persistence";
import { attributedGithub } from "./ownershipFixture";
import { createHash, randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createRecruiterRouter } from "../src/routes/recruiter";
import { createRecruiterResumeRouter } from "../src/routes/candidateResumes";
import {
  createAssessmentReportsRouter,
  publicScorecardRouter,
} from "../src/routes/assessmentReports";
import { createCandidateRouter } from "../src/routes/candidate";

const prefix = randomUUID();
const actor = (label: string) => `${prefix}-${label}`;
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: actor(label),
    email: label === "alpha" ? "private@example.test" : null,
    name: label === "alpha" ? '  =Example "Candidate"' : null,
  }),
});
const app = express();
app.use(requestId, express.json());
app.use(
  "/api/v1/recruiter",
  createRecruiterResumeRouter(auth),
  createRecruiterRouter(auth),
);
app.use("/api/v1/candidate", createCandidateRouter(auth));
app.use("/api/v1/report", createAssessmentReportsRouter(auth));
app.use("/api/v1/public/scorecards", publicScorecardRouter);
app.use(errorHandler);
const base = "/api/v1/recruiter";
const headers = (label = "one") => ({ Authorization: `Bearer ${label}` });
const jobs = `${base}/jobs`;
const candidates = `${base}/candidates`;
const candidateRecord = (label: string) =>
  prisma.candidateProfile.findFirstOrThrow({
    where: { user: { clerkUserId: actor(label) } },
  });
const recruiterRecord = (label: string) =>
  prisma.recruiterProfile.findFirstOrThrow({
    where: { user: { clerkUserId: actor(label) } },
  });
const getCandidates = (query: Record<string, unknown> = {}, label = "one") =>
  request(app)
    .get(candidates)
    .set(headers(label))
    .query({ targetRole: "full_stack", ...query });
const create = (data: Record<string, unknown> = {}, label = "one") =>
  request(app)
    .post(jobs)
    .set(headers(label))
    .send({
      title: "Build APIs",
      description: "Implementation",
      targetRole: "full_stack",
      ...data,
    });
const secret = "private-repository-link-and-contact";
const sha = "a".repeat(40);

async function assess(
  candidateProfileId: string,
  overallScore: number,
  ready: string,
  when: string,
  available: boolean,
) {
  const run = await prisma.collectionRun.create({
    data: {
      candidateProfileId,
      status: "done",
      metadata: { feedback: secret },
    },
  });
  const ownershipAttribution = await attributedGithub(candidateProfileId);
  const repository = available
    ? await prisma.repositoryEvidence.create({
        data: {
          candidateProfileId,
          collectionRunId: run.id,
          repoFullName: "private/repo",
          repoUrl: "https://github.com/private/repo",
          description: secret,
          qualityScore: 40,
          detectedSignals: {
            ownershipProofId: ownershipAttribution.bindings[0].proofId,
            signals: ["api_routes"],
            frontendFrameworks: ["React", secret],
            provenance: { source: "github_rest", commitSha: sha, treeSha: sha },
          },
        },
      })
    : null;
  const score = await prisma.candidateScore.create({
    data: {
      candidateProfileId,
      collectionRunId: run.id,
      role: "full_stack",
      scoredAt: new Date(when),
      overallScore,
      confidenceLevel: "high",
      dataTrustScore: available ? 0.9 : 0.4,
      componentBreakdown: [
        {
          key: "apiProjects",
          label: secret,
          notes: secret,
          rawScore: 80,
          weightedScore: 80,
          weight: 1,
          effectiveWeight: 1,
          isAvailable: available,
          isRequired: true,
        },
      ],
      evidenceSummary: {
        ownershipAttribution,
        readiness: ready,
        provenance: {
          repositoryEvidenceIds: repository ? [repository.id] : [],
        },
        feedbackEvidence: {
          dataTrust: {
            verifiedOwnershipPlatforms: available ? ["github"] : [],
          },
        },
      },
    },
  });
  await prisma.feedbackReport.create({
    data: {
      candidateScoreId: score.id,
      candidateProfileId,
      role: "full_stack",
      summary: secret,
      strengths: [],
      gaps: [],
      actionPlan: [],
      groundingCitations: [],
      modelVersion: "test",
    },
  });
}

beforeAll(async () => {
  for (const label of ["one", "two", "alpha", "beta", "hidden"]) {
    const recruiter = label === "one" || label === "two";
    await prisma.user.create({
      data: {
        clerkUserId: actor(label),
        ...(recruiter
          ? { role: "recruiter", recruiterProfile: { create: {} } }
          : {
              name: label === "alpha" ? '  =Example "Candidate"' : label,
              ...(label === "alpha" && { email: "private@example.test" }),
              candidateProfile: {
                create: {
                  targetRole: "full_stack",
                  portfolioUrl: "https://private.example.test",
                  consents: {
                    create: [
                      {
                        purpose: "data_collection",
                        granted: true,
                        policyVersion: "1",
                      },
                      {
                        purpose: "recruiter_discovery",
                        granted: label !== "hidden",
                        policyVersion: "1",
                      },
                    ],
                  },
                },
              },
            }),
      },
    });
  }
  await assess(
    (await candidateRecord("alpha")).id,
    99,
    "Ready",
    "2026-11-01",
    false,
  );
  await assess(
    (await candidateRecord("alpha")).id,
    85,
    "Ready",
    "2026-11-10",
    true,
  );
  await assess(
    (await candidateRecord("beta")).id,
    65,
    "Trainable",
    "2026-11-19",
    false,
  );
  await assess(
    (await candidateRecord("hidden")).id,
    100,
    "Ready",
    "2026-11-19",
    true,
  );
});

// Independent scenarios share the same fixture account. Start each with fresh windows.
const windows = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:56379");
beforeEach(async () => {
  const { userId } = await recruiterRecord("one");
  await windows.del(
    ...["HIRING_MUTATION", "CSV", "DISCOVERY", "COMPARISON", "CALIBRATION"].map(
      (op) => "devrank:" + op + ":" + userId,
    ),
  );
});
afterAll(() => {
  windows.disconnect();
});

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

describe("recruiter API", () => {
  it("requires authentication and a recruiter role", async () => {
    for (const path of [jobs, candidates, `${candidates}/export.csv`]) {
      await request(app).get(path).expect(401);
      await request(app).get(path).set(headers("alpha")).expect(403);
    }
  });

  it("creates, retrieves, updates and closes owned jobs", async () => {
    await create({ acceptedReadiness: ["unrecognized"] }).expect(400);
    await create({ recruiterProfileId: "other" }).expect(400);
    const { id } = (
      await create({
        requiredSkills: ["React"],
        acceptedReadiness: ["Ready"],
        minScore: 75,
      }).expect(201)
    ).body.data;
    const result = await request(app)
      .get(`${jobs}/${id}`)
      .set(headers())
      .expect(200);
    expect(result.body.data).toMatchObject({
      status: "draft",
      acceptedReadiness: ["Ready"],
      requiredSkills: ["React"],
      minScore: 75,
    });
    await request(app)
      .patch(`${jobs}/${id}`)
      .set(headers())
      .send({ status: "open", title: "Updated", blindReview: true })
      .expect(200);
    expect(
      (
        await request(app)
          .get(jobs)
          .set(headers())
          .query({ status: "open", search: "Updated" })
          .expect(200)
      ).body.data.map((job: { id: string }) => job.id),
    ).toContain(id);
    for (const method of ["get", "patch"] as const)
      await request(app)
        [method](`${jobs}/${id}`)
        .set(headers("two"))
        .send({ title: "Changed" })
        .expect(404);
    await request(app)
      .post(`${jobs}/${id}/close`)
      .set(headers("two"))
      .expect(404);
    await getCandidates({ jobId: id }, "two").expect(404);
    expect(
      (
        await request(app)
          .post(`${jobs}/${id}/close`)
          .set(headers())
          .expect(200)
      ).body.data.status,
    ).toBe("closed");
    await request(app).post(`${jobs}/${id}/close`).set(headers()).expect(200);
    await request(app)
      .patch(`${jobs}/${id}`)
      .set(headers())
      .send({ status: "open" })
      .expect(409);
  });

  it("filters latest deterministic snapshots and orders before pagination", async () => {
    const latest = await getCandidates({ sort: "recent", limit: 1 }).expect(
      200,
    );
    expect(latest.body.data[0]).toMatchObject({
      overallScore: 65,
      readiness: "Trainable",
      evidenceAvailable: false,
    });
    expect(latest.body.meta).toMatchObject({ total: 2, totalPages: 2 });
    const second = await getCandidates({
      sort: "recent",
      limit: 1,
      page: 2,
    }).expect(200);
    expect(second.body.data[0].overallScore).toBe(85);
    expect(
      (await getCandidates({ minScore: 90 }).expect(200)).body.data,
    ).toEqual([]);
    expect(
      (await getCandidates({ page: 999 }).expect(200)).body.meta.total,
    ).toBe(2);
    const filtered = await getCandidates({
      skills: "react.js,API development",
      readiness: "Ready",
      minScore: 80,
      minDataTrust: 0.8,
      evidenceAvailable: "true",
      verifiedPlatform: "github",
      search: "React",
      sort: "trust",
    }).expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].topSkills).toEqual([
      "API development",
      "React",
    ]);
  });

  it("keeps blind assessment projections and references private across recruiters and job settings", async () => {
    const owner = await candidateRecord("alpha");
    const { id } = (
      await create({
        blindReview: true,
        requiredSkills: ["React", "Docker"],
        acceptedReadiness: ["Ready"],
      }).expect(201)
    ).body.data;
    const result = await getCandidates({
      jobId: id,
      blindReview: false,
    }).expect(200);
    const candidate = result.body.data[0];
    expect(candidate).toMatchObject({
      blindReview: true,
      name: null,
      email: null,
      canViewContact: false,
      skillOverlap: { matched: ["React"], missing: ["Docker"] },
    });
    const path = `${candidates}/${candidate.candidateProfileId}`;
    const detail = await request(app)
      .get(path)
      .set(headers())
      .query({ jobId: id, blindReview: false })
      .expect(200);
    expect(detail.body.data.components).toEqual([
      {
        key: "apiProjects",
        rawScore: 80,
        effectiveWeight: 1,
        weightedScore: 80,
        isRequired: true,
        status: "observed",
        isLowerBound: false,
      },
    ]);
    for (const value of [
      owner.id,
      owner.userId,
      "private@example.test",
      "private.example.test",
      'Candidate"',
      secret,
      "github.com",
    ])
      expect(detail.text).not.toContain(value);
    await request(app).get(path).set(headers("two")).expect(404);
    const general = (await getCandidates({ readiness: "Ready" }).expect(200))
      .body.data[0].candidateProfileId;
    await request(app)
      .get(`${candidates}/${general}`)
      .set(headers("two"))
      .expect(404);
    await request(app)
      .get(`${candidates}/${general}`)
      .set(headers())
      .query({ blindReview: false })
      .expect(404);
    expect(
      (await getCandidates({ jobId: id, search: "Example" }).expect(200)).body
        .data,
    ).toEqual([]);
  });

  it("requires contact consent, and a blind job cannot authorize a resume download", async () => {
    const owner = await candidateRecord("alpha");
    const recruiter = await recruiterRecord("one");
    const { id } = (
      await create({ status: "open", blindReview: true }).expect(201)
    ).body.data;
    const named = `${candidates}/${owner.id}`;
    expect(
      (
        await request(app)
          .get(named)
          .set(headers())
          .query({ blindReview: false })
          .expect(200)
      ).body.data.email,
    ).toBeNull();
    await request(app)
      .put("/api/v1/candidate/consents")
      .set(headers("alpha"))
      .send({
        consents: [
          { purpose: "contact_sharing", granted: true, policyVersion: "1.0.0" },
          { purpose: "resume_sharing", granted: true, policyVersion: "1.0.0" },
        ],
      })
      .expect(200);
    expect(
      (
        await request(app)
          .get(named)
          .set(headers())
          .query({ blindReview: false })
          .expect(200)
      ).body.data.email,
    ).toBe("private@example.test");
    await vi.waitFor(async () =>
      expect(
        await prisma.auditLog.count({
          where: { entityId: owner.id, action: "disclosure.contact_sent" },
        }),
      ).toBe(1),
    );
    expect(
      (
        await getCandidates({ blindReview: false, readiness: "Ready" }).expect(
          200,
        )
      ).body.data[0].email,
    ).toBeNull();
    await prisma.pipelineEntry.create({
      data: { jobPostingId: id, candidateProfileId: owner.id },
    });
    await prisma.candidateResume.create({
      data: {
        candidateProfileId: owner.id,
        content: Uint8Array.from([1, 2, 3]),
      },
    });
    expect(
      (await prisma.jobPosting.findUniqueOrThrow({ where: { id } }))
        .recruiterProfileId,
    ).toBe(recruiter.id);
    await request(app)
      .get(`${named}/resume`)
      .set(headers())
      .query({ jobId: id })
      .expect(404);
    await request(app).get(`${named}/resume`).set(headers()).expect(404);
    await request(app).get(`${named}/resume`).set(headers("two")).expect(404);
  });

  it("bounds CSV exports and indicates truncation", async () => {
    const ids = Array.from({ length: 501 }, (_, index) =>
      actor(`export-${index}`),
    );
    await prisma.user.createMany({
      data: ids.map((id) => ({ id, clerkUserId: id })),
    });
    await prisma.candidateProfile.createMany({
      data: ids.map((id) => ({ id, userId: id, targetRole: "sde" })),
    });
    await prisma.candidateConsent.createMany({
      data: ids.map((id) => ({
        candidateProfileId: id,
        purpose: "recruiter_discovery",
        granted: true,
        policyVersion: "1",
      })),
    });
    const response = await request(app)
      .get(`${candidates}/export.csv`)
      .set(headers())
      .query({ targetRole: "sde" })
      .expect(200);
    expect(response.headers["x-export-truncated"]).toBe("true");
    expect(response.text.trimEnd().split("\r\n")).toHaveLength(501);
  });

  it("exports safely escaped CSV, audits it, and respects revocation in every discovery view", async () => {
    const owner = await candidateRecord("alpha");
    const path = `${candidates}/export.csv`;
    const named = await request(app)
      .get(path)
      .set(headers())
      .query({
        blindReview: false,
        readiness: "Ready",
        targetRole: "full_stack",
      })
      .expect(200);
    expect(named.text).toContain("'=Example");
    expect(named.text).toContain('""Candidate""');
    expect(named.text).not.toContain("private@example.test");
    expect(named.text.split("\r\n")[0]).toBe(
      '"candidateReference","name","role","score","experimentalReadiness","scoringVersion","ruleVersion","ruleHash","dataTrust","skills","assessmentWithheldReason","evidenceProvenance","evidenceFreshness","evidenceAvailability","verifiedOwnershipPlatforms","deploymentReachability"',
    );
    expect(named.text).toContain(',"Fetched","unknown","","github",""\r\n');
    expect(named.headers["cache-control"]).toBe("no-store");
    const blind = await request(app)
      .get(path)
      .set(headers())
      .query({ readiness: "Ready", targetRole: "full_stack" })
      .expect(200);
    expect(blind.text).toContain("br_");
    expect(blind.text).not.toContain("Example");
    expect(blind.text).not.toContain(owner.id);
    const actorRow = await prisma.user.findUniqueOrThrow({
      where: { clerkUserId: actor("one") },
    });
    expect(
      await prisma.auditLog.count({
        where: {
          actorUserId: actorRow.id,
          action: "recruiter.candidates_exported",
        },
      }),
    ).toBe(3);
    await request(app)
      .put("/api/v1/candidate/consents")
      .set(headers("alpha"))
      .send({ consents: [{ purpose: "recruiter_discovery", granted: false }] })
      .expect(200);
    expect(
      (await getCandidates({ readiness: "Ready" }).expect(200)).body.data,
    ).toEqual([]);
    expect(
      (
        await request(app)
          .get(path)
          .set(headers())
          .query({ targetRole: "full_stack", readiness: "Ready" })
          .expect(200)
      ).text,
    ).not.toContain("br_");
    await request(app)
      .get(`${candidates}/${owner.id}`)
      .set(headers())
      .query({ blindReview: false })
      .expect(404);
  });
});

const scorePolicy = {
  scoringVersion: 1,
  scoringRuleVersion: 3,
  scoringRuleHash: "f".repeat(64),
};
const consentPath = "/api/v1/candidate/consents";
const consent = (label: string, purpose: string, granted: boolean) =>
  request(app)
    .put(consentPath)
    .set(headers(label))
    .send({ consents: [{ purpose, granted, policyVersion: "1.0.0" }] });

async function reviewCandidate(
  label: string,
  targetRole: "full_stack" | "backend" = "full_stack",
) {
  return prisma.candidateProfile.create({
    data: {
      targetRole,
      user: {
        create: {
          clerkUserId: actor(label),
          role: "candidate",
          name: ' =Private "Name"',
          email: `secret-${label}-${prefix}@example.test`,
        },
      },
      consents: {
        create: [
          { purpose: "data_collection", granted: true, policyVersion: "1" },
          { purpose: "recruiter_discovery", granted: true, policyVersion: "1" },
          { purpose: "recruiter_outreach", granted: true, policyVersion: "1" },
        ],
      },
    },
  });
}

async function reviewScore(
  candidateProfileId: string,
  value: number,
  {
    role = "full_stack",
    policy = scorePolicy,
    status = "observed",
    lowerBound = false,
    insufficient = false,
    scoredAt = new Date("2026-11-20"),
    repositoryObservedAt,
    attributed = true,
  }: {
    role?: "full_stack" | "backend";
    policy?: typeof scorePolicy;
    status?: "observed" | "missing" | "unavailable";
    lowerBound?: boolean;
    insufficient?: boolean;
    scoredAt?: Date;
    repositoryObservedAt?: Date;
    attributed?: boolean;
  } = {},
) {
  const run = await prisma.collectionRun.create({
    data: { candidateProfileId, status: "done" },
  });
  const attribution = attributed
    ? await attributedGithub(candidateProfileId)
    : undefined;
  const repo = await prisma.repositoryEvidence.create({
    data: {
      candidateProfileId,
      collectionRunId: run.id,
      repoFullName: "private/example",
      repoUrl: "https://github.com/private/example",
      qualityScore: 30,
      createdAt: repositoryObservedAt,
      detectedSignals: {
        ...(attribution && {
          ownershipProofId: attribution.bindings[0].proofId,
        }),
        ...(repositoryObservedAt && { scanStatus: "complete" }),
        signals: ["api_routes"],
        frontendFrameworks: ["React", secret],
        provenance: { source: "github_rest", commitSha: sha, treeSha: sha },
      },
    },
  });
  return prisma.candidateScore.create({
    data: {
      candidateProfileId,
      collectionRunId: run.id,
      role,
      scoredAt,
      overallScore: value,
      confidenceLevel: "high",
      dataTrustScore: 0.9,
      isInsufficientData: insufficient,
      componentBreakdown: [
        {
          key: "apiProjects",
          label: secret,
          notes: secret,
          weight: 1,
          effectiveWeight: 1,
          rawScore: value,
          weightedScore: value,
          isRequired: true,
          isAvailable: status === "observed",
        },
      ],
      evidenceSummary: {
        ...policy,
        ...(attribution && { ownershipAttribution: attribution }),
        readiness: "Ready",
        provenance: {
          repositoryEvidenceIds: status === "observed" ? [repo.id] : [],
        },
        feedbackEvidence: {
          components: [
            { key: "apiProjects", status, isLowerBound: lowerBound },
          ],
          dataTrust: {
            verifiedOwnershipPlatforms: status === "observed" ? ["github"] : [],
            score: status === "observed" ? 0.9 : null,
          },
        },
      },
    },
  });
}

const openJob = async (fields: Record<string, unknown> = {}, label = "one") =>
  (await create({ status: "open", ...fields }, label).expect(201)).body.data
    .id as string;
const compare = (jobId: string, candidateIds: string[], label = "one") =>
  request(app)
    .post(`${base}/compare`)
    .set(headers(label))
    .send({ jobId, candidateIds, blindReview: false });
const pipelinePath = (jobId: string) => `${jobs}/${jobId}/pipeline`;
const shortlist = (
  jobId: string,
  candidateProfileId: string,
  fields = {},
  label = "one",
) =>
  request(app)
    .post(pipelinePath(jobId))
    .set(headers(label))
    .send({ candidateProfileId, ...fields });
const update = (
  jobId: string,
  reference: string,
  stage: string,
  fields = {},
  label = "one",
) =>
  request(app)
    .patch(`${pipelinePath(jobId)}/${reference}`)
    .set(headers(label))
    .send({ stage, ...fields });
const decision = (
  jobId: string,
  reference: string,
  decision: string,
  fields = {},
) =>
  request(app)
    .post(`${candidates}/${reference}/decision`)
    .set(headers())
    .send({ jobId, decision, ...fields });
const calibration = (label = "one") =>
  request(app).get(`${base}/calibration`).set(headers(label));

describe("Day 25 recruiter review", () => {
  beforeEach(() => vi.stubEnv("OPENAI_API_KEY", ""));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("compares the latest job-role snapshots in input order and projects only verified evidence", async () => {
    const a = await reviewCandidate("compare-a");
    const b = await reviewCandidate("compare-b");
    await reviewScore(a.id, 16);
    await reviewScore(a.id, 86, {
      scoredAt: new Date("2026-11-21"),
      lowerBound: true,
    });
    await reviewScore(a.id, 99, {
      role: "backend",
      scoredAt: new Date("2026-11-22"),
    });
    await reviewScore(b.id, 0);
    const job = await openJob({ requiredSkills: ["React", "Docker"] });
    const { body } = await compare(job, [b.id, a.id]).expect(200);
    expect(body.data).toMatchObject({
      jobId: job,
      comparableScores: true,
      role: "full_stack",
      candidates: [
        {
          candidateProfileId: b.id,
          overallScore: 0,
          components: [{ rawScore: 0, status: "observed" }],
        },
        {
          candidateProfileId: a.id,
          overallScore: 86,
          readiness: "Ready",
          verifiedPlatforms: ["github"],
          components: [{ rawScore: 86, isLowerBound: true, weightedScore: 86 }],
          skillOverlap: { matched: ["React"], missing: ["Docker"] },
        },
      ],
      summary: { source: "deterministic" },
    });
    expect(JSON.stringify(body)).not.toMatch(
      /private\/example|@example\.test|private-repository-link-and-contact/,
    );
    await compare(job, [a.id, b.id], "two").expect(404);
    await compare(job, [a.id, b.id], "compare-a").expect(403);
    await compare(job, [a.id, a.id]).expect(400);
  });

  it("keeps missing, unavailable, insufficient and unassessed evidence distinct", async () => {
    const people = await Promise.all(
      ["missing", "unavailable", "unassessed"].map((s) =>
        reviewCandidate(`compare-${s}`),
      ),
    );
    await reviewScore(people[0].id, 0, {
      status: "missing",
      insufficient: true,
    });
    await reviewScore(people[1].id, 0, {
      status: "unavailable",
      insufficient: true,
    });
    const { body } = await compare(
      await openJob(),
      people.map(({ id }) => id),
    ).expect(200);
    expect(body.data.comparableScores).toBe(false);
    expect(body.data.candidates).toMatchObject([
      {
        overallScore: null,
        dataTrustScore: null,
        readiness: "Insufficient Data",
        components: [
          { rawScore: null, weightedScore: null, status: "missing" },
        ],
      },
      {
        overallScore: null,
        components: [{ rawScore: null, status: "unavailable" }],
      },
      { overallScore: null, readiness: null, scoredAt: null, components: [] },
    ]);
  });

  it("rejects mismatched roles, scoring formulas, rule versions and fingerprints", async () => {
    const a = await reviewCandidate("versions-a");
    const b = await reviewCandidate("versions-b");
    const wrongRole = await reviewCandidate("wrong-role", "backend");
    const job = await openJob();
    await reviewScore(a.id, 90);
    await compare(job, [a.id, wrongRole.id]).expect(409);
    const revisions = [
      { ...scorePolicy, scoringVersion: 2 },
      { ...scorePolicy, scoringRuleVersion: 4 },
      { ...scorePolicy, scoringRuleHash: "0".repeat(64) },
    ];
    for (const [i, policy] of revisions.entries()) {
      await reviewScore(b.id, 75, {
        policy,
        scoredAt: new Date(`2026-11-2${i}`),
      });
      await compare(job, [a.id, b.id]).expect(409);
    }
  });

  it("enforces scoped blind references, redacts pipeline text and rechecks discovery consent", async () => {
    const a = await reviewCandidate("blind-review-a");
    const b = await reviewCandidate("blind-review-b");
    const job = await openJob();
    await shortlist(job, a.id, { notes: secret }).expect(201);
    await request(app)
      .patch(`${jobs}/${job}`)
      .set(headers())
      .send({ blindReview: true })
      .expect(200);
    const blind = await request(app)
      .get(pipelinePath(job))
      .set(headers())
      .query({ blindReview: false })
      .expect(200);
    const ref = blind.body.data[0].candidateProfileId as string;
    expect(blind.body.data[0]).toMatchObject({
      name: null,
      notes: null,
      interviewFeedback: null,
      blindReview: true,
    });
    expect(JSON.stringify(blind.body)).not.toContain(secret);
    await compare(job, [a.id, b.id]).expect(404);
    const recruiter = await recruiterRecord("one");
    const bRef =
      "br_" +
      createHash("sha256")
        .update(`${job}:${b.id}:${recruiter.blindReviewKey}`)
        .digest("hex");
    const otherJob = await openJob({ blindReview: true });
    await compare(otherJob, [ref, bRef]).expect(404);
    const result = await compare(job, [ref, bRef]).expect(200);
    expect(result.body.data.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          candidateProfileId: ref,
          name: null,
          canOutreach: false,
        }),
      ]),
    );
    await update(job, ref, "screening", { notes: secret }).expect(403);
    await update(job, ref, "screening").expect(200);
    await update(job, ref, "interview").expect(403);
    await consent("blind-review-a", "recruiter_discovery", false).expect(200);
    await compare(job, [ref, bRef]).expect(404);
    await update(job, ref, "rejected").expect(404);
    expect(
      (await request(app).get(pipelinePath(job)).set(headers()).expect(200))
        .body.data,
    ).toEqual([]);
  });

  it("grounds AI selections and rechecks eligibility after the provider responds", async () => {
    const a = await reviewCandidate("ai-review-a");
    const b = await reviewCandidate("ai-review-b");
    const job = await openJob({ requiredSkills: [secret] });
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const provider = vi.fn(async (_url: string, options: RequestInit) => {
      const submitted = String(options.body);
      expect(submitted).not.toContain(a.id);
      expect(submitted).not.toContain(secret);
      expect(submitted).not.toContain("Private");
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ highlightIndexes: [1, 0] }),
              },
            ],
          },
        ],
      });
    });
    vi.stubGlobal("fetch", provider);
    expect(
      (await compare(job, [a.id, b.id]).expect(200)).body.data.summary.source,
    ).toBe("openai");
    provider.mockResolvedValueOnce(
      Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [
              { type: "output_text", text: '{"highlightIndexes":[99]}' },
            ],
          },
        ],
      }),
    );
    expect(
      (await compare(job, [a.id, b.id]).expect(200)).body.data.summary.source,
    ).toBe("deterministic");
    provider.mockImplementationOnce(async () => {
      await consent("ai-review-a", "recruiter_discovery", false).expect(200);
      return Response.json({});
    });
    await compare(job, [a.id, b.id]).expect(404);
    expect(provider).toHaveBeenCalledTimes(3);
  });

  it("shortlists once under concurrent requests and records allowed stages, feedback and decisions", async () => {
    const a = await reviewCandidate("stages-a");
    const original = await reviewScore(a.id, 80);
    const job = await openJob();
    const { recruiterProfile } = await prisma.jobPosting.findUniqueOrThrow({
      where: { id: job },
      select: { recruiterProfile: { select: { userId: true } } },
    });
    await prisma.accountNotificationPreferences.createMany({
      data: [
        { userId: a.userId, recruitmentActivity: true },
        { userId: recruiterProfile.userId, recruitmentActivity: true },
      ],
    });
    const attempts = await Promise.all([
      shortlist(job, a.id, { notes: secret }),
      shortlist(job, a.id, { notes: secret }),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 201]);
    const created = attempts[0].body.data;
    expect(created.history).toEqual([
      { from: null, to: "shortlisted", at: created.updatedAt, decision: null },
    ]);
    await decision(job, a.id, "interview").expect(409);
    await update(job, a.id, "screening", {
      interviewFeedback: "Too early",
    }).expect(409);
    await update(job, a.id, "screening", {
      expectedStage: "shortlisted",
    }).expect(200);
    await consent("stages-a", "recruiter_outreach", false).expect(200);
    await decision(job, a.id, "interview").expect(403);
    await consent("stages-a", "recruiter_outreach", true).expect(200);
    const interview = await decision(job, a.id, "interview", {
      expectedStage: "screening",
    }).expect(200);
    await update(job, a.id, "offer", {
      expectedUpdatedAt: interview.body.data.updatedAt,
      interviewFeedback: "Explained trade-offs",
      recruiterRating: 4,
    }).expect(200);
    const hired = (
      await decision(job, a.id, "accept", { expectedStage: "offer" }).expect(
        200,
      )
    ).body.data;
    const duplicate = (
      await decision(job, a.id, "accept", { expectedStage: "offer" }).expect(
        200,
      )
    ).body.data;
    expect(hired).toEqual(duplicate);
    expect(hired.history.map(({ to }: { to: string }) => to)).toEqual([
      "shortlisted",
      "screening",
      "interview",
      "offer",
      "hired",
    ]);
    expect(hired).toMatchObject({
      recruiterRating: 4,
      hiredOutcome: true,
      interviewFeedback: "Explained trade-offs",
      notes: secret,
    });
    await decision(job, a.id, "reject").expect(409);
    await update(job, a.id, "screening").expect(409);
    const events = await prisma.auditLog.findMany({
      where: { entityId: hired.id },
    });
    expect(
      events.filter(
        ({ action }) => action === "recruiter.pipeline_stage_changed",
      ),
    ).toHaveLength(5);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          metadata: expect.objectContaining({ decision: "accept" }),
        }),
      ]),
    );
    const pipelineEvents = await prisma.notificationOutbox.findMany({
      where: { kind: "pipelineUpdated", reference: job },
      select: { userId: true },
    });
    expect(pipelineEvents).toEqual(
      Array.from({ length: 4 }, () => ({
        userId: recruiterProfile.userId,
      })),
    );
    expect(JSON.stringify(events)).not.toMatch(
      /Explained trade-offs|private-repository-link-and-contact/,
    );
    expect(
      (
        await prisma.pipelineEntry.findUniqueOrThrow({
          where: { id: hired.id },
        })
      ).candidateScoreId,
    ).toBe(original.id);
    expect(
      await prisma.candidateScore.findUniqueOrThrow({
        where: { id: original.id },
      }),
    ).toEqual(original);
  });

  it("preserves the original role pin, restricts admission and rejects competing edits", async () => {
    const person = await reviewCandidate("r4-review");
    const score = await reviewScore(person.id, 78);
    await shortlist(await openJob({ minScore: 79 }), person.id, {
      overridePreferences: true,
    }).expect(409);
    const job = await openJob({
      experienceLevel: "senior",
      minScore: 78,
      requiredSkills: ["React.js", "Postgres", "Coaching"],
    });
    expect(
      (await prisma.jobPosting.findUniqueOrThrow({ where: { id: job } }))
        .requiredSkills,
    ).toEqual(["React", "PostgreSQL", "Coaching"]);
    await shortlist(job, person.id).expect(409);
    const entry = (
      await shortlist(job, person.id, { overridePreferences: true }).expect(201)
    ).body.data;
    expect(
      await prisma.auditLog.count({
        where: { entityId: entry.id, action: "recruiter.preference_override" },
      }),
    ).toBe(1);
    await prisma.candidateProfile.update({
      where: { id: person.id },
      data: { targetRole: "backend" },
    });
    const rows = () =>
      request(app)
        .get(pipelinePath(job))
        .set(headers())
        .query({ blindReview: true });
    expect((await rows()).body.data[0]).toMatchObject({
      roleChanged: true,
      pinnedAssessment: "eligible",
      name: null,
      notes: null,
    });
    await consent("r4-review", "data_collection", false).expect(200);
    expect((await rows()).body.data[0].pinnedAssessment).toBe("withheld");
    const edits = await Promise.all(
      ["left", "right"].map((notes) =>
        update(job, person.id, "shortlisted", {
          notes,
          expectedUpdatedAt: entry.updatedAt,
        }),
      ),
    );
    expect(edits.map((e) => e.status).sort()).toEqual([200, 409]);
    await update(job, person.id, "shortlisted", { recruiterRating: 3 }).expect(
      409,
    );
    expect(
      (
        await prisma.pipelineEntry.findUniqueOrThrow({
          where: { id: entry.id },
        })
      ).candidateScoreId,
    ).toBe(score.id);
    await update(job, person.id, "screening").expect(200);
    const race = await Promise.all(
      ["interview", "reject"].map((kind) =>
        decision(job, person.id, kind, { expectedStage: "screening" }),
      ),
    );
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    await consent("r4-review", "recruiter_discovery", false).expect(200);
    expect((await rows()).body.data).toEqual([]);
  });
  it("projects only the current permitted pipeline actions for an owned, consented entry", async () => {
    const user = await reviewCandidate("day29-capabilities");
    const job = await openJob();
    const listing = (query: Record<string, boolean> = {}, actor = "one") =>
      request(app).get(pipelinePath(job)).set(headers(actor)).query(query);
    await shortlist(job, user.id).expect(201);
    await update(job, user.id, "screening").expect(200);
    expect((await listing().expect(200)).body.data[0]).toMatchObject({
      availableStages: ["interview", "rejected"],
      canEditInterviewFeedback: false,
    });
    expect(
      (await listing({ blindReview: true }).expect(200)).body.data[0],
    ).toMatchObject({
      availableStages: ["rejected"],
      canEditInterviewFeedback: false,
      blindReview: true,
      name: null,
    });
    await listing({}, "two").expect(404);
    await consent("day29-capabilities", "recruiter_outreach", false).expect(
      200,
    );
    expect((await listing().expect(200)).body.data[0].availableStages).toEqual([
      "rejected",
    ]);
    await decision(job, user.id, "interview", {
      expectedStage: "screening",
    }).expect(403);
    await consent("day29-capabilities", "recruiter_outreach", true).expect(200);
    const interviewed = await decision(job, user.id, "interview", {
      expectedStage: "screening",
    }).expect(200);
    expect(interviewed.body.data).toMatchObject({
      canEditInterviewFeedback: true,
      history: expect.arrayContaining([
        expect.objectContaining({ to: "interview", decision: "interview" }),
      ]),
    });
    await request(app).post(`${jobs}/${job}/close`).set(headers()).expect(200);
    expect((await listing().expect(200)).body.data[0]).toMatchObject({
      availableStages: [],
      canEditInterviewFeedback: false,
    });
    await consent("day29-capabilities", "recruiter_discovery", false).expect(
      200,
    );
    expect((await listing().expect(200)).body.data).toEqual([]);
  });

  it("projects dossier coverage and trust without exposing a blind candidate's identity", async () => {
    const a = await reviewCandidate("day29-dossier-missing");
    const b = await reviewCandidate("day29-dossier-zero");
    const c = await reviewCandidate("day29-dossier-unavailable");
    await reviewScore(a.id, 0, { status: "missing", insufficient: true });
    await reviewScore(b.id, 0, {
      repositoryObservedAt: new Date(Date.now() - 91 * 86_400_000),
    });
    await reviewScore(c.id, 0, { status: "unavailable", insufficient: true });
    const job = await openJob({ blindReview: true });
    const { body } = await getCandidates({ jobId: job, limit: 100 }).expect(
      200,
    );
    const recruiter = await recruiterRecord("one");
    const ref = (id: string) =>
      "br_" +
      createHash("sha256")
        .update(`${job}:${id}:${recruiter.blindReviewKey}`)
        .digest("hex");
    const detail = (id: string) =>
      request(app)
        .get(`${candidates}/${ref(id)}`)
        .set(headers())
        .query({ jobId: job, blindReview: false });
    const staleTrust = {
      hasStaleEvidence: true,
      staleWarnings: [{ kind: "repository", thresholdDays: 90 }],
    };
    expect(
      body.data.find(
        (item: { candidateProfileId: string }) =>
          item.candidateProfileId === ref(b.id),
      ),
    ).toMatchObject({
      name: null,
      email: null,
      overallScore: 0,
      dataTrustScore: 0.9,
      readiness: "Ready",
      evidenceTrust: staleTrust,
    });
    expect(
      body.data.some(
        (item: { candidateProfileId: string }) =>
          item.candidateProfileId === ref(a.id),
      ),
    ).toBe(true);
    for (const [candidateId, status, rawScore] of [
      [a.id, "missing", null],
      [b.id, "observed", 0],
      [c.id, "unavailable", null],
    ] as const) {
      const dossier = await detail(candidateId).expect(200);
      expect(dossier.body.data).toMatchObject({
        name: null,
        email: null,
        blindReview: true,
        evidenceTrust: {
          provenance: status === "observed" ? ["fetched"] : [],
          ...(status === "observed" ? staleTrust : { hasStaleEvidence: false }),
          hasUnavailableEvidence: status !== "observed",
          hasVerifiedDeploymentReachability: false,
        },
        components: [{ status, rawScore }],
      });
      if (rawScore === null)
        expect(dossier.body.data.dataTrustScore).toBeNull();
    }
    await consent("day29-dossier-zero", "recruiter_discovery", false).expect(
      200,
    );
    await detail(b.id).expect(404);
  });

  it("serializes deterministic discovery summaries from the visible role snapshot", async () => {
    const label = "a4-summary";
    const owner = await reviewCandidate(label);
    const unassessed = await reviewCandidate("a4-unassessed");
    const score = await reviewScore(owner.id, 0, {
      insufficient: true,
      repositoryObservedAt: new Date(Date.now() - 91 * 86_400_000),
    });
    const component = {
      label: secret,
      notes: secret,
      rawScore: 60,
      weightedScore: 12,
      weight: 0.2,
      effectiveWeight: 0.2,
      isAvailable: true,
      isRequired: false,
    };
    await prisma.candidateScore.update({
      where: { id: score.id },
      data: {
        componentBreakdown: [
          { ...component, key: "testingAndDocker", weightedScore: 8 },
          { ...component, key: "frameworkRepos" },
          { ...component, key: "apiProjects" },
          { ...component, key: "databaseEvidence", isAvailable: false },
          { ...component, key: "deployedProjects", isAvailable: false },
          {
            ...component,
            key: "githubActivity",
            rawScore: 0,
            weightedScore: 0,
          },
          { ...component, key: secret, weightedScore: 100 },
        ],
        evidenceSummary: {
          ...(score.evidenceSummary as object),
          feedbackEvidence: {
            components: [
              { key: "frameworkRepos", status: "observed", isLowerBound: true },
              {
                key: "databaseEvidence",
                status: "missing",
                isLowerBound: false,
              },
            ],
            missingPlatforms: ["codeforces"],
            platformShortfall: 1,
            repositoryShortfall: 2,
          },
        },
      },
    });
    await reviewScore(owner.id, 99, { role: "backend" });
    const jobId = await openJob({
      blindReview: true,
      requiredSkills: ["react", "Docker"],
    });
    const query = { jobId, blindReview: false, limit: 100 };
    const recruiter = await recruiterRecord("one");
    const ref = (id: string) =>
      "br_" +
      createHash("sha256")
        .update(`${jobId}:${id}:${recruiter.blindReviewKey}`)
        .digest("hex");
    const rows = (await getCandidates(query).expect(200)).body.data;
    const item = rows.find(
      (candidate: { candidateProfileId: string }) =>
        candidate.candidateProfileId === ref(owner.id),
    );
    expect(item).toMatchObject({
      blindReview: true,
      name: null,
      email: null,
      overallScore: null,
      readiness: "Insufficient Data",
      dataTrustScore: 0.9,
      components: [],
      skillOverlap: { matched: ["React"], missing: ["Docker"] },
      evidenceTrust: {
        provenance: ["fetched"],
        hasStaleEvidence: true,
        staleWarnings: [{ kind: "repository", thresholdDays: 90 }],
      },
    });
    expect(item.matchSummary).toEqual({
      strengths: [
        { key: "apiProjects", weightedScore: 12 },
        { key: "frameworkRepos", weightedScore: 12 },
      ],
      componentGaps: [
        { key: "databaseEvidence", kind: "missing" },
        { key: "deployedProjects", kind: "unavailable" },
        { key: "frameworkRepos", kind: "partial" },
        { key: "githubActivity", kind: "zero" },
      ],
      missingPlatforms: ["codeforces"],
      platformShortfall: 1,
      repositoryShortfall: 2,
    });
    const unassessedRow = rows.find(
      (candidate: { candidateProfileId: string }) =>
        candidate.candidateProfileId === ref(unassessed.id),
    );
    expect(unassessedRow).toMatchObject({
      readiness: null,
      dataTrustScore: null,
      skillOverlap: { matched: [], missing: ["React", "Docker"] },
    });
    expect(unassessedRow).not.toHaveProperty("matchSummary");
    for (const privateValue of [
      secret,
      owner.id,
      owner.userId,
      score.id,
      "github.com",
    ])
      expect(JSON.stringify(item)).not.toContain(privateValue);
    expect((await getCandidates(query).expect(200)).body.data).toEqual(rows);
    await getCandidates(query, "two").expect(404);
    await getCandidates(query, label).expect(403);
    await consent(label, "recruiter_discovery", false).expect(200);
    expect(
      (await getCandidates(query).expect(200)).body.data,
    ).not.toContainEqual(
      expect.objectContaining({ candidateProfileId: item.candidateProfileId }),
    );
  });

  it("isolates recruiter jobs and CSV, protects resume access and rejects changes to closed jobs", async () => {
    const a = await reviewCandidate("pipeline-isolation");
    await reviewScore(a.id, 80);
    const job = await openJob();
    await shortlist(job, a.id, { notes: secret }, "two").expect(404);
    await shortlist(job, a.id, { notes: secret }).expect(201);
    await reviewScore(a.id, 0, {
      status: "unavailable",
      scoredAt: new Date("2026-11-21"),
    });
    const csv = (label = "one") =>
      request(app)
        .get(`${pipelinePath(job)}/export.csv`)
        .set(headers(label));
    await csv("two").expect(404);
    const exported = await csv().expect(200);
    expect(exported.text).toContain(`"' =Private ""Name"""`);
    expect(exported.text).not.toMatch(
      /@example\.test|private-repository-link-and-contact/,
    );
    expect(exported.text.split("\r\n")[0]).toContain(
      '"evidenceProvenance","evidenceFreshness","evidenceAvailability","verifiedOwnershipPlatforms","deploymentReachability"',
    );
    expect(exported.text).toContain(',"Fetched","unknown","","github",""\r\n');
    expect(exported.headers["x-export-truncated"]).toBe("false");
    await prisma.candidateResume.create({
      data: { candidateProfileId: a.id, content: Uint8Array.from([1, 2, 3]) },
    });
    const resume = () =>
      request(app)
        .get(`${candidates}/${a.id}/resume`)
        .set(headers())
        .query({ jobId: job });
    await resume().expect(404);
    await consent("pipeline-isolation", "resume_sharing", true).expect(200);
    await resume().expect(200);
    await vi.waitFor(async () => {
      const { userId } = await prisma.candidateProfile.findUniqueOrThrow({
        where: { id: a.id },
      });
      let json = "";
      await streamPersonalData(userId, async (chunk) => {
        json += chunk;
      });
      const activity = JSON.parse(json).candidateProfile.sharingActivity.map(
        (entry: { action: string; createdAt: string }) => ({
          ...entry,
          createdAt: new Date(entry.createdAt),
        }),
      );
      expect(activity).toContainEqual({
        action: "disclosure.export_included",
        createdAt: expect.any(Date),
      });
      expect(activity).toContainEqual({
        action: "disclosure.resume_sent",
        createdAt: expect.any(Date),
      });
    });
    await consent("pipeline-isolation", "resume_sharing", false).expect(200);
    await resume().expect(404);
    await request(app).get(pipelinePath(job)).set(headers("two")).expect(404);
    await update(job, a.id, "screening", {}, "two").expect(404);
    await request(app)
      .patch(`${jobs}/${job}`)
      .set(headers())
      .send({ targetRole: "backend" })
      .expect(409);
    await consent("pipeline-isolation", "resume_sharing", true).expect(200);
    await consent("pipeline-isolation", "recruiter_discovery", false).expect(
      200,
    );
    await resume().expect(404);
    await request(app).post(`${jobs}/${job}/close`).set(headers()).expect(200);
    await update(job, a.id, "screening").expect(409);
    expect((await csv().expect(200)).text).not.toContain(a.id);
  });

  it("calibrates pinned assessments against terminal interview outcomes with cohort and per-metric limits", async () => {
    const job = await openJob({}, "two");
    const snapshots = [];
    for (let index = 0; index < 5; index++) {
      const person = await reviewCandidate(`cal-${index}`);
      const hired = index >= 3;
      snapshots.push(
        await reviewScore(person.id, hired ? 100 : 0, {
          lowerBound: index === 0,
        }),
      );
      await shortlist(job, person.id, { notes: secret }, "two").expect(201);
      await update(job, person.id, "screening", {}, "two").expect(200);
      await update(job, person.id, "interview", {}, "two").expect(200);
      if (hired) await update(job, person.id, "offer", {}, "two").expect(200);
      await update(
        job,
        person.id,
        hired ? "hired" : "rejected",
        {
          interviewFeedback: secret,
          expectedUpdatedAt: (
            await prisma.pipelineEntry.findFirstOrThrow({
              where: { jobPostingId: job, candidateProfileId: person.id },
            })
          ).updatedAt.toISOString(),
        },
        "two",
      ).expect(200);
      if (index === 3)
        expect((await calibration("two").expect(200)).body.data).toMatchObject({
          status: "insufficient_sample",
          cohorts: [],
        });
      await reviewScore(person.id, hired ? 0 : 100, {
        scoredAt: new Date("2026-11-28"),
      });
    }
    const otherJob = await openJob({}, "two");
    await shortlist(
      otherJob,
      snapshots[0].candidateProfileId,
      {},
      "two",
    ).expect(201);
    await update(
      otherJob,
      snapshots[0].candidateProfileId,
      "rejected",
      {},
      "two",
    ).expect(200);

    const { body } = await calibration("two").expect(200);
    expect(body.data).toEqual({
      minimumSampleSize: 5,
      status: "available",
      cohorts: [
        {
          role: "full_stack",
          ...scorePolicy,
          metrics: [
            {
              key: "overallScore",
              sampleSize: 5,
              correlation: expect.closeTo(1, 10),
            },
          ],
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain(secret);
    expect((await calibration().expect(200)).body.data.cohorts).toEqual([]);
    for (const snapshot of snapshots)
      expect(
        await prisma.candidateScore.findUniqueOrThrow({
          where: { id: snapshot.id },
        }),
      ).toEqual(snapshot);
    const extra = await reviewCandidate("cal-extra");
    await reviewScore(extra.id, 0);
    await shortlist(job, extra.id, {}, "two").expect(201);
    await update(job, extra.id, "screening", {}, "two").expect(200);
    await update(job, extra.id, "interview", {}, "two").expect(200);
    await update(job, extra.id, "rejected", {}, "two").expect(200);
    const differentRule = await reviewCandidate("cal-new-rule");
    await reviewScore(differentRule.id, 100, {
      policy: { ...scorePolicy, scoringRuleVersion: 4 },
    });
    await shortlist(job, differentRule.id, {}, "two").expect(201);
    await update(job, differentRule.id, "screening", {}, "two").expect(200);
    await update(job, differentRule.id, "interview", {}, "two").expect(200);
    await update(job, differentRule.id, "rejected", {}, "two").expect(200);
    expect((await calibration("two").expect(200)).body.data.cohorts).toEqual([
      {
        role: "full_stack",
        ...scorePolicy,
        metrics: [
          {
            key: "apiProjects",
            sampleSize: 5,
            correlation: expect.closeTo(1, 10),
          },
          {
            key: "overallScore",
            sampleSize: 6,
            correlation: expect.closeTo(1, 10),
          },
        ],
      },
    ]);
    await consent("cal-4", "recruiter_discovery", false).expect(200);
    expect((await calibration("two").expect(200)).body.data).toMatchObject({
      status: "insufficient_sample",
      cohorts: [],
    });
  });
});

it("withholds the same exploratory candidate across ranking, filters, comparison, CSV, PDF and existing public links", async () => {
  const label = "external-ownership";
  const profile = await reviewCandidate(label);
  const prior = await reviewScore(profile.id, 99, { attributed: false });
  const { id: other } = await reviewCandidate("external-ownership-other");
  await reviewScore(other, 88);
  const job = await openJob({ blindReview: false });
  const query = { jobId: job, blindReview: false };
  const ownerReport = (scoreId: string) =>
    request(app).get("/api/v1/report").set(headers(label)).query({ scoreId });
  const publish = (scoreId: string) =>
    request(app)
      .post("/api/v1/candidate/scorecard/share")
      .set(headers(label))
      .send({ scoreId });
  const pdf = (scoreId: string) =>
    request(app)
      .get("/api/v1/report/assessment.pdf")
      .set(headers(label))
      .query({ scoreId });
  const lookup = () =>
    request(app).get(`${candidates}/${profile.id}`).set(headers()).query(query);
  const csv = () =>
    request(app).get(`${candidates}/export.csv`).set(headers()).query(query);
  const unverified = (item: Record<string, unknown>) => {
    expect(item).toMatchObject({
      overallScore: null,
      readiness: null,
      dataTrustScore: null,
      confidenceLevel: null,
      topSkills: [],
      verifiedPlatforms: [],
      evidenceAvailable: false,
      assessmentWithheldReason: expect.stringContaining("fresh evaluation"),
    });
  };
  await consent(label, "scorecard_sharing", true).expect(200);
  const own = await ownerReport(prior.id).expect(200);
  expect(own.body.data.latestScore.overallScore).toBe(99);
  expect(own.body.data.evidence).toMatchObject({
    verifiedOwnershipPlatforms: [],
    ownershipAttributionKnown: false,
  });
  unverified((await lookup().expect(200)).body.data);
  unverified(
    (await compare(job, [profile.id, other]).expect(200)).body.data
      .candidates[0],
  );
  for (const filter of [
    { minScore: 95 },
    { minDataTrust: 0.8 },
    { skills: "API development" },
    { readiness: "Ready" },
    { verifiedPlatform: "github" },
  ]) {
    const result = await getCandidates({ ...query, ...filter }).expect(200);
    expect(
      result.body.data.some(
        (item: { candidateProfileId: string }) =>
          item.candidateProfileId === profile.id,
      ),
    ).toBe(false);
  }
  const before = await csv().expect(200);
  expect(before.text).toContain("fresh evaluation");
  expect(before.text).not.toContain('"99"');
  await shortlist(job, profile.id).expect(201);
  const pipeline = await request(app)
    .get(`${pipelinePath(job)}/export.csv`)
    .set(headers())
    .expect(200);
  expect(pipeline.text).toContain("fresh evaluation");
  await publish(prior.id).expect(409);
  await pdf(prior.id).expect(409);

  const proof = await attributedGithub(profile.id);
  unverified((await lookup().expect(200)).body.data);
  const now = await reviewScore(profile.id, 99, {
    scoredAt: new Date("2026-12-05"),
  });
  const ranked = await getCandidates({ ...query, minScore: 95 }).expect(200);
  expect(
    ranked.body.data.map(
      (item: { candidateProfileId: string }) => item.candidateProfileId,
    ),
  ).toContain(profile.id);
  const proved = (await lookup().expect(200)).body.data;
  expect(proved).toMatchObject({
    overallScore: 99,
    readiness: "Ready",
    verifiedPlatforms: ["github"],
    evidenceAvailable: true,
  });
  expect(proved.topSkills).toContain("API development");
  expect((await csv().expect(200)).text).toContain('"99"');
  const published = (await publish(now.id).expect(201)).body.data.path;
  await pdf(now.id).expect(200);
  expect(
    (await request(app).get(published).expect(200)).body.data,
  ).toMatchObject({
    overallScore: 99,
    verifiedOwnershipPlatforms: ["github"],
    componentCoverage: { observed: 1, total: 1 },
  });
  await publish(prior.id).expect(409);

  await consent(label, "data_collection", false).expect(200);
  expect(
    (await lookup().expect(200)).body.data.assessmentWithheldReason,
  ).toContain("consent");
  expect(
    (await request(app).get(published).expect(200)).body.data.overallScore,
  ).toBeNull();
  await consent(label, "data_collection", true).expect(200);
  await prisma.platformAccount.update({
    where: { id: proof.bindings[0].accountId },
    data: { isVerified: false, ownershipEndedAt: new Date() },
  });
  unverified((await lookup().expect(200)).body.data);
  await prisma.platformAccount.update({
    where: { id: proof.bindings[0].accountId },
    data: {
      isVerified: true,
      handle: "another-fixture",
      proofId: randomUUID(),
    },
  });
  unverified((await lookup().expect(200)).body.data);
  expect(
    (await request(app).get(published).expect(200)).body.data,
  ).toMatchObject({
    overallScore: null,
    readiness: null,
    dataTrustScore: null,
  });
  await consent(label, "scorecard_sharing", false).expect(200);
  await request(app).get(published).expect(404);
  expect(
    (await ownerReport(now.id).expect(200)).body.data.latestScore.overallScore,
  ).toBe(99);
});

it("publishes only finalized assessments, keeps pins and ignores late older completions", async () => {
  const label = "publication";
  const profile = await reviewCandidate(label);
  const previous = await reviewScore(profile.id, 91);
  const next = await reviewScore(profile.id, 62, {
    scoredAt: new Date("2026-11-22"),
  });
  const status = async (
    row: typeof next,
    status: "done" | "failed" | "generating_feedback",
  ) =>
    prisma.collectionRun.update({
      where: { id: row.collectionRunId },
      data: { status },
    });
  const read = async () =>
    (await request(app).get("/api/v1/report").set(headers(label)).expect(200))
      .body.data.latestScore;
  const detail = async () =>
    (
      await request(app)
        .get(candidates + "/" + profile.id)
        .query({ blindReview: false })
        .set(headers())
        .expect(200)
    ).body.data;
  await status(next, "failed");
  await status(previous, "generating_feedback");
  expect(await read()).toBeNull();
  expect((await detail()).overallScore).toBeNull();
  await status(previous, "done");
  expect((await read()).overallScore).toBe(91);
  expect((await detail()).overallScore).toBe(91);
  const job = await openJob();
  await shortlist(job, profile.id).expect(201);
  await consent(label, "scorecard_sharing", true).expect(200);
  const publish = (scoreId?: string) =>
    request(app)
      .post("/api/v1/candidate/scorecard/share")
      .set(headers(label))
      .send({ scoreId });
  await publish(next.id).expect(409);
  const link = (await publish().expect(201)).body.data.path;
  await status(next, "generating_feedback");
  expect((await read()).id).toBe(previous.id);
  const older = await reviewScore(profile.id, 85, {
    scoredAt: new Date("2026-11-21"),
  });
  await status(older, "generating_feedback");
  await status(next, "done");
  await status(older, "done");
  const insufficient = await reviewScore(profile.id, 0, {
    scoredAt: new Date("2026-11-23"),
    insufficient: true,
  });
  expect((await read()).id).toBe(next.id);
  expect(
    (await request(app).get("/api/v1/report").set(headers(label)).expect(200))
      .body.data.newerPrivateScoreId,
  ).toBe(insufficient.id);
  expect((await detail()).overallScore).toBe(62);
  expect(
    (await request(app).get(link).expect(200)).body.data.overallScore,
  ).toBe(91);
  expect(
    await prisma.pipelineEntry.findFirst({
      where: { jobPostingId: job, candidateProfileId: profile.id },
    }),
  ).toMatchObject({ candidateScoreId: previous.id });
});

it("filters fresh, stale and unknown citations before pagination and export", async () => {
  const selected = new Map<string, string>();
  for (const [status, age] of [
    ["fresh", 1],
    ["stale", 91],
    ["unknown", -1],
  ] as const) {
    const { id } = await reviewCandidate("age-" + status);
    selected.set(status, id);
    await reviewScore(id, 81, {
      repositoryObservedAt: new Date(Date.now() - age * 86400000),
    });
  }
  for (const [freshness, id] of selected) {
    const query = { freshness, blindReview: false, limit: 100 };
    const { body } = await getCandidates(query).expect(200);
    expect(body.data).toContainEqual(
      expect.objectContaining({
        candidateProfileId: id,
        evidenceTrust: expect.objectContaining({ freshness }),
      }),
    );
    const csv = await request(app)
      .get(candidates + "/export.csv")
      .query(query)
      .set(headers())
      .expect(200);
    expect(csv.text).toContain(id);
    for (const other of selected.values())
      if (other !== id) expect(csv.text).not.toContain(other);
    expect(
      (await getCandidates({ ...query, limit: 1 }).expect(200)).body.meta.total,
    ).toBe(body.meta.total);
  }
  await getCandidates({ freshness: "yesterday" }).expect(400);
});

it("uses only supported fields in mixed-source discovery, filters, CSV, comparison and pinned shares", async () => {
  await seedScoringRules(prisma);
  const profiles = await Promise.all(
    ["mixed-max", "mixed-control"].map(async (label) => {
      const { id: candidateProfileId } = await reviewCandidate(label);
      const proof = (await attributedGithub(candidateProfileId)).bindings[0];
      if (label === "mixed-max")
        await prisma.platformAccount.create({
          data: {
            candidateProfileId,
            platform: "leetcode",
            handle: "claim",
            collectionMethod: "manual_entry",
            manualStats: {
              problemsSolved: 50000,
              contestsParticipated: 10000,
              contestRating: 10000,
            },
          },
        });
      const { id: collectionRunId } = await prisma.collectionRun.create({
        data: { candidateProfileId, status: "done" },
      });
      for (const key of ["a", "b", "c"])
        await prisma.repositoryEvidence.create({
          data: {
            candidateProfileId,
            collectionRunId,
            repoFullName: proof.handle + "/" + key,
            repoUrl: "https://github.com/" + proof.handle + "/" + key,
            qualityScore: key === "c" ? 100 : 80,
            detectedSignals: {
              ownershipProofId: key === "c" ? "unrelated" : proof.proofId,
              scanStatus: "complete",
              signals: [
                "api_routes",
                "frontend_framework",
                "database_schema",
                "database_migrations",
                "unit_tests",
                "integration_tests",
                "ci_cd",
                "dockerfile",
                "compose",
              ],
              provenance: {
                treeSha: key.repeat(40),
                commitSha: sha,
                source: "github_rest",
              },
            },
          },
        });
      const stored = await scoreCollectionRun(
        prisma,
        candidateProfileId,
        collectionRunId,
      );
      expect(
        await scoreCollectionRun(prisma, candidateProfileId, collectionRunId),
      ).toEqual(stored);
      return { id: candidateProfileId, stored, proof };
    }),
  );
  const [max, control] = profiles;
  const read = async () =>
    (
      await request(app)
        .get("/api/v1/report")
        .set(headers("mixed-max"))
        .expect(200)
    ).body.data;
  const report = await read();
  expect(report.latestScore.overallScore).toBeGreaterThan(
    report.supportedScore.overallScore,
  );
  expect(report.evidence.codingObservations[0].origin).toBe("self_reported");
  expect(report.supportedScore).toMatchObject({
    verifiedOwnershipPlatforms: ["github"],
    overallScore: 84.71,
    scoringVersion: 3,
    dataTrustScore: 1,
    evidenceSummary: { repositoriesAnalyzed: 2 },
  });
  const job = await openJob();
  const detail = async () =>
    (
      await request(app)
        .get(candidates + "/" + max.id)
        .query({ jobId: job, blindReview: false })
        .set(headers())
        .expect(200)
    ).body.data;
  expect(await detail()).toMatchObject({
    overallScore: 84.71,
    verifiedPlatforms: ["github"],
    evidenceTrust: { freshness: "fresh", provenance: ["fetched"] },
  });
  const compared = (await compare(job, [max.id, control.id]).expect(200)).body
    .data;
  expect(
    compared.candidates.map(
      (item: { overallScore: number }) => item.overallScore,
    ),
  ).toEqual([84.71, 84.71]);
  const restricted = await openJob({ minScore: 85 });
  await shortlist(restricted, max.id, { overridePreferences: true }).expect(
    409,
  );
  await compare(restricted, [max.id, control.id]).expect(404);
  const query = { jobId: job, blindReview: false, minScore: 85 };
  const csv = await request(app)
    .get(candidates + "/export.csv")
    .query(query)
    .set(headers())
    .expect(200);
  expect(csv.text).not.toContain(max.id);
  expect((await getCandidates(query).expect(200)).body.data).not.toContainEqual(
    expect.objectContaining({ candidateProfileId: max.id }),
  );
  await consent("mixed-max", "scorecard_sharing", true).expect(200);
  const link = (
    await request(app)
      .post("/api/v1/candidate/scorecard/share")
      .set(headers("mixed-max"))
      .send({ scoreId: max.stored.id })
      .expect(201)
  ).body.data.path;
  expect((await request(app).get(link).expect(200)).body.data).toMatchObject({
    overallScore: 84.71,
    scoringVersion: 3,
    freshness: "fresh",
    componentCoverage: { observed: 5, total: 6 },
  });
  await prisma.platformAccount.update({
    where: { id: max.proof.accountId },
    data: { isVerified: false },
  });
  expect((await detail()).overallScore).toBeNull();
  expect(
    (await request(app).get(link).expect(200)).body.data.overallScore,
  ).toBeNull();
  expect((await read()).supportedScore).toBeNull();
  expect((await read()).latestScore.overallScore).toBe(
    report.latestScore.overallScore,
  );
});

it("uses the timestamp and metrics of the proof-bound coding row and rechecks its expiry", async () => {
  await seedScoringRules(prisma);
  const label = "coding-citations";
  const { id: candidateProfileId } = await reviewCandidate(label, "backend");
  const { id: collectionRunId } = await prisma.collectionRun.create({
    data: { candidateProfileId, status: "done" },
  });
  const scope = { candidateProfileId, collectionRunId };
  const github = (await attributedGithub(candidateProfileId)).bindings[0];
  await prisma.repositoryEvidence.create({
    data: {
      ...scope,
      repoFullName: github.handle + "/project",
      repoUrl: "https://github.com/" + github.handle + "/project",
      qualityScore: 60,
      commitCount: 100,
      detectedSignals: {
        signals: ["api_routes", "database_schema", "unit_tests"],
        scanStatus: "complete",
        ownershipProofId: github.proofId,
        provenance: { source: "github_rest", commitSha: sha, treeSha: sha },
      },
    },
  });
  const proofId = randomUUID();
  const handle = "verified" + proofId.slice(0, 8);
  const account = await prisma.platformAccount.create({
    data: {
      candidateProfileId,
      platform: "codeforces",
      handle,
      proofId,
      proofSource: "challenge",
      verifiedAt: new Date(0),
      proofExpiresAt: new Date(Date.now() + 86400000),
      isVerified: true,
      collectionMethod: "hybrid",
      manualStats: { problemsSolved: 50000 },
    },
  });
  for (const valid of [true, false])
    await prisma.platformSnapshot.create({
      data: {
        ...scope,
        platform: "codeforces",
        collectionMethod: "auto_fetched",
        rawPayload: {},
        trustWeight: 1,
        fetchedAt: new Date(Date.now() - (valid ? 15 : 1) * 86400000),
        normalizedMetrics: {
          handle,
          ownershipProofId: valid ? proofId : "other",
          problemsSolved: valid ? 30 : 300,
          provenance: { source: "codeforces_api" },
        },
      },
    });
  await scoreCollectionRun(prisma, candidateProfileId, collectionRunId);
  const query = {
    targetRole: "backend",
    blindReview: false,
    verifiedPlatform: "codeforces",
  };
  const detail = async () =>
    (
      await request(app)
        .get(candidates + "/" + candidateProfileId)
        .set(headers())
        .query({ blindReview: false })
        .expect(200)
    ).body.data;
  const result = await detail();
  expect(result.components).toContainEqual(
    expect.objectContaining({
      key: "codingProfile",
      rawScore: 7,
      weightedScore: 1.05,
    }),
  );
  expect(result.evidenceTrust).toMatchObject({
    freshness: "stale",
    staleWarnings: [
      { kind: "platform", platform: "codeforces", thresholdDays: 14 },
    ],
  });
  expect(
    (await getCandidates({ ...query, freshness: "stale" }).expect(200)).body
      .data,
  ).toContainEqual(expect.objectContaining({ candidateProfileId }));
  expect(
    (await getCandidates({ ...query, freshness: "fresh" }).expect(200)).body
      .data,
  ).not.toContainEqual(expect.objectContaining({ candidateProfileId }));
  await prisma.platformAccount.update({
    where: { id: account.id },
    data: { proofExpiresAt: new Date(Date.now() - 1000) },
  });
  expect(await detail()).toMatchObject({
    overallScore: null,
    readiness: null,
    components: [],
    verifiedPlatforms: [],
  });
});

async function publishedGitlab(label: string) {
  await seedScoringRules(prisma);

  const { id: candidateProfileId } = await reviewCandidate(label);
  const { id: collectionRunId } = await prisma.collectionRun.create({
    data: { candidateProfileId, status: "done" },
  });
  const scope = { candidateProfileId, collectionRunId };
  const handle = "lab_" + randomUUID().slice(0, 8);
  const proofId = randomUUID();
  const account = await prisma.platformAccount.create({
    data: {
      candidateProfileId,
      platform: "gitlab",
      handle,
      providerId: "982716",
      proofSource: "clerk",
      proofId,
      verifiedAt: new Date(0),
      isVerified: true,
    },
  });
  await prisma.platformAccount.create({
    data: {
      candidateProfileId,
      platform: "hackerrank",
      handle,
      collectionMethod: "manual_entry",
      manualStats: {
        problemsSolved: 50000,
        certifications: "private certificate",
      },
    },
  });
  const now = new Date().toISOString();
  const repositories = ["a", "b"].map((name, i) => ({
    githubRepositoryId: i + 1,
    repoFullName: handle + "/" + name,
    repoUrl: "https://gitlab.com/" + handle + "/" + name,
    description: null,
    primaryLanguage: "TypeScript",
    stars: 0,
    forks: 0,
    lastPushedAt: null,
    defaultBranch: "main",
    languages: null,
    commitCount: null,
    commitCountIsLowerBound: false,
    lastCommitAt: null,
    latestCommitSha: sha,
    languagePercentages: { TypeScript: 100 },
    projectCommitCount: 10,
    projectCommitCountIsLowerBound: false,
    lastActivityAt: now,
    lastProjectCommitAt: now,
  }));
  await prisma.platformSnapshot.create({
    data: {
      ...scope,
      platform: "gitlab",
      collectionMethod: "auto_fetched",
      trustWeight: 1,
      rawPayload: {},
      normalizedMetrics: {
        handle,
        ownershipProofId: proofId,
        repositoryListingComplete: true,
        eligibleRepositoryCount: 2,
        repositories,
        repositoryScan: { exclusions: [] },
        provenance: { source: "gitlab_rest" },
      },
    },
  });
  for (const [i, repo] of repositories.entries()) {
    await prisma.repositoryEvidence.create({
      data: {
        ...scope,
        repoFullName: repo.repoFullName,
        repoUrl: repo.repoUrl,
        qualityScore: 80,
        detectedSignals: {
          ownershipProofId: proofId,
          scanStatus: "complete",
          signals: [
            "api_routes",
            "frontend_framework",
            "database_schema",
            "unit_tests",
          ],
          provenance: {
            source: "gitlab_rest",
            treeSha: (i ? "b" : "a").repeat(40),
            commitSha: sha,
          },
        },
      },
    });
  }
  const scores = await Promise.all(
    [1, 2].map(() =>
      scoreCollectionRun(prisma, candidateProfileId, collectionRunId),
    ),
  );
  expect(scores[0].id).toBe(scores[1].id);
  const report = (
    await request(app).get("/api/v1/report").set(headers(label)).expect(200)
  ).body.data;
  const dashboard = await request(app)
    .get("/api/v1/candidate/dashboard")
    .set(headers(label))
    .expect(200);
  expect(dashboard.body.data.observations).toMatchObject([
    { platform: "gitlab", metrics: { eligibleRepositoryCount: 2 } },
  ]);
  expect(report.evidence.repositoryEvidences[0]).toMatchObject({
    provenance: { source: "gitlab_rest" },
    gitlabProject: { projectCommitCount: 10 },
  });
  expect(report.supportedScore.verifiedOwnershipPlatforms).toEqual(["gitlab"]);
  const detail = async () =>
    (
      await request(app)
        .get(candidates + "/" + candidateProfileId)
        .query({ blindReview: false })
        .set(headers())
        .expect(200)
    ).body.data;
  const result = await detail();
  expect(result.overallScore).toBeGreaterThan(0);
  expect(result.overallScore).toBe(report.supportedScore.overallScore);
  expect(result.topSkills).toContain("API development");
  expect(JSON.stringify(result)).not.toMatch(
    /hackerrank|private certificate|982716/i,
  );
  expect(
    (
      await getCandidates({
        verifiedPlatform: "gitlab",
        blindReview: false,
      }).expect(200)
    ).body.data,
  ).toContainEqual(expect.objectContaining({ candidateProfileId }));
  return { account, detail, handle, candidateProfileId };
}

it("publishes only proof-bound GitLab projects and withdraws them on unlink", async () => {
  const { account, detail } = await publishedGitlab("gitlab-review");
  await prisma.platformAccount.delete({ where: { id: account.id } });
  expect(await detail()).toMatchObject({
    overallScore: null,
    verifiedPlatforms: [],
    topSkills: [],
  });
});

it("withdraws recruiter evidence on signed GitLab disconnect and keeps it withheld after reconnect", async () => {
  const label = "gitlab-disconnect";
  const subject = actor(label);
  const { account, detail, handle, candidateProfileId } =
    await publishedGitlab(label);
  const currentObservations = async () =>
    (
      await request(app)
        .get("/api/v1/candidate/dashboard")
        .set(headers(label))
        .expect(200)
    ).body.data.observations;
  const where = { id: account.id };
  const now = new Date();
  const version = now.getTime();
  await prisma.platformAccount.update({ where, data: { lastSyncedAt: now } });
  const secret = "whsec_" + Buffer.from(randomUUID()).toString("base64");
  vi.stubEnv("CLERK_WEBHOOK_SECRET", secret);
  const hook = express().use(
    requestId,
    express.raw({ type: "application/json" }),
    createWebhooksRouter(),
    errorHandler,
  );
  const id = randomUUID();
  const payload = JSON.stringify({
    type: "user.updated",
    timestamp: version,
    data: { id: subject, updated_at: version, external_accounts: [] },
  });
  try {
    await request(hook)
      .post("/clerk")
      .set("Content-Type", "application/json")
      .set("svix-id", id)
      .set("svix-timestamp", String(Math.floor(version / 1000)))
      .set("svix-signature", new Webhook(secret).sign(id, now, payload))
      .send(payload)
      .expect(200);
    expect(await prisma.platformAccount.findUnique({ where })).toMatchObject({
      isVerified: false,
      ownershipEndedAt: expect.any(Date),
      lastSyncedAt: null,
    });
    const withheld = {
      overallScore: null,
      verifiedPlatforms: [],
      topSkills: [],
    };
    expect(await detail()).toMatchObject(withheld);
    expect(await currentObservations()).toEqual([]);
    expect(
      (
        await getCandidates({
          verifiedPlatform: "gitlab",
          blindReview: false,
        }).expect(200)
      ).body.data,
    ).not.toContainEqual(expect.objectContaining({ candidateProfileId }));
    await consent(label, "data_collection", false).expect(200);
    await consent(label, "recruiter_discovery", false).expect(200);
    const reconnect = createRequireAuth({
      resolveToken: async () => ({
        userId: subject,
        email: null,
        name: null,
        updatedAtMs: version + 1,
        gitlab: {
          handle,
          providerId: account.providerId!,
          externalAccountId: "eac_reconnected",
        },
      }),
    });
    const candidateApp = express().use(
      requestId,
      express.json(),
      createCandidateRouter(reconnect),
      errorHandler,
    );
    await request(candidateApp)
      .put("/platforms")
      .set(headers(label))
      .send({ platform: "gitlab", handle })
      .expect(200);
    const renewed = await prisma.platformAccount.findUniqueOrThrow({ where });
    expect(renewed).toMatchObject({
      isVerified: true,
      proofId: expect.any(String),
      lastSyncedAt: null,
    });
    expect(renewed.proofId).not.toBe(account.proofId);
    expect(await currentObservations()).toEqual([]);
    expect(
      (await request(app).get(consentPath).set(headers(label)).expect(200)).body
        .data.permissions,
    ).toMatchObject({ data_collection: false, recruiter_discovery: false });
    await request(app)
      .get(candidates + "/" + candidateProfileId)
      .set(headers())
      .expect(404);
    await consent(label, "data_collection", true).expect(200);
    await consent(label, "recruiter_discovery", true).expect(200);
    expect(await detail()).toMatchObject(withheld);
    expect(await currentObservations()).toEqual([]);
  } finally {
    vi.unstubAllEnvs();
    await prisma.clerkSyncState.deleteMany({ where: { subject } });
    await prisma.clerkDelivery.deleteMany({ where: { id } });
  }
});
