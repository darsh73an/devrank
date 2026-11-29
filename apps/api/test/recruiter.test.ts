import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createRecruiterRouter } from "../src/routes/recruiter";
import { createRecruiterResumeRouter } from "../src/routes/candidateResumes";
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
      skills: "react,API development",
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
      { key: "apiProjects", rawScore: 80, isRequired: true },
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
          { purpose: "contact_sharing", granted: true },
          { purpose: "resume_sharing", granted: true },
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
