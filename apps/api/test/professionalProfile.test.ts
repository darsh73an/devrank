import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PROFESSIONAL_PROFILE_LIMITS,
  ProfessionalProfileSchema,
  PublicProfessionalProfileSchema,
} from "@devrank/contracts";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createCandidateRouter } from "../src/routes/candidate";
import { publicProfessionalProfileRouter } from "../src/routes/professionalProfile";
import { findDiscoverableCandidateIds } from "../src/services/recruiterDiscovery";

const prefix = `professional-${randomUUID()}`;
const clerkId = (label: string) => `${prefix}-${label}`;
const email = (label: string) => `${clerkId(label)}@example.test`;
const name = "Candidate Name";
const imageUrl = "https://img.clerk.com/example";
const app = express();
app.use(requestId, express.json());
app.use(
  "/api/v1/candidate",
  createCandidateRouter(
    createRequireAuth({
      resolveToken: async (label) => ({
        userId: clerkId(label),
        email: email(label),
        name,
        imageUrl,
      }),
    }),
  ),
);
app.use("/api/v1/public/profiles", publicProfessionalProfileRouter);
app.use(errorHandler);

const base = "/api/v1/candidate/professional-profile";
const legacy = "/api/v1/candidate/profile";
const owner = (
  method: "get" | "put" | "post" | "delete",
  path = "",
  label = "owner",
) =>
  request(app)
    [method](base + path)
    .set("authorization", `Bearer ${label}`);
const publicGet = (id: string) =>
  request(app).get(`/api/v1/public/profiles/${id}`);
const lookup = (label: string) =>
  prisma.candidateProfile.findFirstOrThrow({
    where: { user: { clerkUserId: clerkId(label) } },
  });

const education = {
  institution: "University",
  degree: "BSc",
  fieldOfStudy: "Computer Science",
  startDate: "2023-09-01",
};
const experience = {
  company: "Company",
  position: "Engineer",
  employmentType: "internship",
  startDate: "2024-02-29",
} as const;
const project = {
  name: "Demo",
  description: "Built a demo",
  technologies: ["TypeScript"],
  demoUrl: "https://demo.example.test/",
  displayOrder: 3,
};

beforeAll(async () => {
  await Promise.all(
    [
      "owner",
      "other",
      "fresher",
      "public",
      "limit",
      "existing",
      "recruiter",
      "unregistered",
      "throttled",
    ].map((label) =>
      prisma.user.create({
        data: {
          clerkUserId: clerkId(label),
          email: email(label),
          name,
          ...(label === "recruiter"
            ? { role: "recruiter", recruiterProfile: { create: {} } }
            : label === "unregistered"
              ? {}
              : {
                  candidateProfile: {
                    create:
                      label === "existing"
                        ? {
                            onboardingStep: "evaluation",
                            targetRole: "backend",
                            bio: "Existing bio",
                            location: "Existing city",
                            portfolioUrl: "https://portfolio.example.test",
                            deploymentUrls: ["https://separate.example.test"],
                          }
                        : {},
                  },
                }),
        },
      }),
    ),
  );
});

afterAll(async () => {
  const actor = { clerkUserId: { startsWith: prefix } };
  await prisma.supportTicket.deleteMany({ where: { owner: actor } });
  await prisma.auditLog.deleteMany({ where: { actor } });
  await prisma.user.deleteMany({ where: actor });
  await prisma.$disconnect();
  await pool.end();
});

describe("professional profile API", () => {
  it("requires authenticated candidates with an existing profile", async () => {
    await request(app).get(base).expect(401);
    await owner("get", "", "recruiter").expect(403);
    await owner("get", "", "unregistered").expect(403);
    await owner("post", "/skills", "recruiter")
      .send({ name: "Go" })
      .expect(403);
    await owner("get", "/public-preview", "recruiter").expect(403);
  });

  it("reads, updates and clears professional fields while retaining the legacy profile contract", async () => {
    const initial = await owner("get", "", "existing")
      .expect(200)
      .expect("Cache-Control", "no-store");
    expect(ProfessionalProfileSchema.parse(initial.body.data)).toMatchObject({
      name,
      imageUrl,
      headline: null,
      bio: "Existing bio",
      location: "Existing city",
      openToWork: false,
      visibility: { visibility: "private", publicId: null, consentedAt: null },
    });
    const changed = await owner("put", "", "existing")
      .send({
        headline: "  Backend Developer ",
        bio: "New bio",
        location: null,
        linkedinUrl: "https://www.linkedin.com/in/candidate",
        openToWork: true,
        availability: "flexible",
      })
      .expect(200);
    expect(changed.body.data).toMatchObject({
      headline: "Backend Developer",
      bio: "New bio",
      location: null,
      availability: "flexible",
      openToWork: true,
    });
    const old = await request(app)
      .get(legacy)
      .set("authorization", "Bearer existing")
      .expect(200);
    expect(old.body.data).toMatchObject({
      bio: "New bio",
      location: null,
      onboardingStep: "evaluation",
      targetRole: "backend",
      portfolioUrl: "https://portfolio.example.test",
      deploymentUrls: ["https://separate.example.test"],
    });
    expect(old.body.data).not.toHaveProperty("headline");
    const cleared = await owner("put", "", "existing")
      .send({ bio: null, headline: null, linkedinUrl: null, openToWork: false })
      .expect(200);
    expect(cleared.body.data).toMatchObject({
      bio: null,
      headline: null,
      linkedinUrl: null,
      openToWork: false,
    });
  });

  it("normalizes skill labels, rejects duplicates and accepts case-only edits", async () => {
    const created = await owner("post", "/skills")
      .send({ name: "  Ｎｏｄｅ   JS " })
      .expect(201);
    expect(created.body.data).toEqual({
      id: expect.any(String),
      name: "Node JS",
      source: "self_reported",
    });
    await owner("post", "/skills").send({ name: "node js" }).expect(409);
    const path = `/skills/${created.body.data.id}`;
    await owner("put", path).send({ name: "node js" }).expect(200);
    const other = await owner("post", "/skills")
      .send({ name: "Go" })
      .expect(201);
    await owner("put", path).send({ name: "GO" }).expect(409);
    await owner("delete", path).expect(204);
    await owner("delete", `/skills/${other.body.data.id}`).expect(204);
    expect((await owner("get").expect(200)).body.data.skills).toEqual([]);
  });

  it.each([
    {
      section: "education",
      input: education,
      changes: { currentlyStudying: true },
    },
    {
      section: "experience",
      input: experience,
      changes: { position: "Senior Engineer" },
    },
    {
      section: "featured-projects",
      input: project,
      changes: {
        displayOrder: 0,
        repositoryUrl: "https://github.com/candidate/repo",
      },
    },
  ] as const)(
    "creates, replaces, lists and deletes $section records",
    async ({ section, input, changes }) => {
      const path = `/${section}`;
      const first = await owner("post", path).send(input).expect(201);
      const second = await owner("post", path)
        .send({ ...input, ...changes })
        .expect(201);
      const id = first.body.data.id;
      const changed = await owner("put", `${path}/${id}`)
        .send({ ...input, ...changes })
        .expect(200);
      expect(changed.body.data).toMatchObject({ id, ...changes });
      await owner("delete", `${path}/${second.body.data.id}`).expect(204);
      const key =
        section === "featured-projects" ? "featuredProjects" : section;
      expect((await owner("get").expect(200)).body.data[key]).toEqual([
        changed.body.data,
      ]);
      await owner("delete", `${path}/${id}`).expect(204);
      expect((await owner("get").expect(200)).body.data[key]).toEqual([]);
    },
  );

  it.each([
    { section: "skills", input: { name: "Rust" } },
    { section: "education", input: education },
    { section: "experience", input: experience },
    { section: "featured-projects", input: project },
  ] as const)(
    "rejects editing or deleting another candidate's $section by ID",
    async ({ section, input }) => {
      const path = `/${section}`;
      const response = await owner("post", path).send(input).expect(201);
      const item = `${path}/${response.body.data.id}`;
      await owner("put", item, "other").send(input).expect(404);
      await owner("delete", item, "other").expect(404);
      await owner("delete", item).expect(204);
    },
  );

  it.each([
    { path: "", payload: { headline: "<img src=x>" } },
    {
      path: "",
      payload: {
        userId: "other",
        publicProfileId: randomUUID(),
        openToWork: true,
      },
    },
    {
      path: "",
      payload: {
        linkedinUrl: "https://linkedin.com.example.test/in/candidate",
      },
    },
    { path: "", payload: { portfolioUrl: "https://user:secret@example.test" } },
    { path: "", payload: { bio: "a".repeat(1001) } },
    { path: "/skills", payload: { name: "React", isVerified: true } },
    { path: "/skills", payload: { name: "a".repeat(81) } },
    { path: "/education", payload: { ...education, endDate: "2022-01-01" } },
    { path: "/education", payload: { ...education, startDate: "2023-02-29" } },
    { path: "/education", payload: { ...education, startDate: "0000-01-01" } },
    {
      path: "/experience",
      payload: { ...experience, currentlyWorking: true, endDate: "2024-03-01" },
    },
    {
      path: "/experience",
      payload: { ...experience, employmentType: "administrator" },
    },
    {
      path: "/featured-projects",
      payload: { ...project, demoUrl: "javascript:alert(1)" },
    },
    {
      path: "/featured-projects",
      payload: { ...project, endDate: "2023-01-01" },
    },
    {
      path: "/featured-projects",
      payload: { ...project, technologies: ["React", "react"] },
    },
    { path: "/featured-projects", payload: { ...project, displayOrder: -1 } },
  ])("rejects invalid input %#", async ({ path, payload }) => {
    const response = await owner(path ? "post" : "put", path, "other")
      .send(payload)
      .expect(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("professional profile completeness and limits", () => {
  it("reports ordered, actionable gaps and permits 100 percent without employment", async () => {
    const initial = (await owner("get", "/completeness", "fresher").expect(200))
      .body.data;
    expect(initial).toMatchObject({ percentage: 0, completedSections: [] });
    expect(initial.missingSections).toEqual(
      initial.recommendations.map(
        ({ section }: { section: string }) => section,
      ),
    );
    expect(
      initial.recommendations.every(
        ({ message }: { message: string }) => message.length > 15,
      ),
    ).toBe(true);
    await owner("put", "", "fresher")
      .send({
        headline: "Student developer",
        bio: "Learning TypeScript",
        location: "Remote",
        portfolioUrl: "https://portfolio.example.test",
        availability: "immediate",
      })
      .expect(200);
    const partial = (await owner("get", "/completeness", "fresher").expect(200))
      .body.data;
    expect(partial).toMatchObject({
      percentage: 71,
      missingSections: ["skills", "background"],
    });
    await owner("post", "/skills", "fresher")
      .send({ name: "TypeScript" })
      .expect(201);
    await owner("post", "/education", "fresher")
      .send({ ...education, currentlyStudying: true })
      .expect(201);
    const full = (await owner("get", "", "fresher").expect(200)).body.data;
    expect(full.experience).toEqual([]);
    expect(full.completeness).toMatchObject({
      percentage: 100,
      missingSections: [],
      recommendations: [],
    });
    expect(
      (await owner("get", "/completeness", "fresher").expect(200)).body.data,
    ).toEqual(full.completeness);
  });

  it("serializes concurrent creates at each per-candidate record limit", async () => {
    const { id } = await lookup("limit");
    await prisma.candidateProfile.update({
      where: { id },
      data: {
        professionalSkills: {
          create: Array.from(
            { length: PROFESSIONAL_PROFILE_LIMITS.skills - 1 },
            (_, index) => ({
              name: `Skill ${index}`,
              normalizedName: `skill ${index}`,
            }),
          ),
        },
        education: {
          create: Array.from(
            { length: PROFESSIONAL_PROFILE_LIMITS.education - 1 },
            () => ({ ...education, startDate: new Date(education.startDate) }),
          ),
        },
        experience: {
          create: Array.from(
            { length: PROFESSIONAL_PROFILE_LIMITS.experience - 1 },
            () => ({
              ...experience,
              startDate: new Date(experience.startDate),
            }),
          ),
        },
        featuredProjects: {
          create: Array.from(
            { length: PROFESSIONAL_PROFILE_LIMITS.featuredProjects - 1 },
            () => project,
          ),
        },
      },
    });
    for (const [path, first, second] of [
      ["/skills", { name: "New Skill One" }, { name: "New Skill Two" }],
      ["/education", education, education],
      ["/experience", experience, experience],
      ["/featured-projects", project, project],
    ] as const) {
      const results = await Promise.all([
        owner("post", path, "limit").send(first),
        owner("post", path, "limit").send(second),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
      const created = results.find(({ status }) => status === 201)!;
      await owner("delete", `${path}/${created.body.data.id}`, "limit").expect(
        204,
      );
      await owner("post", path, "limit").send(first).expect(201);
    }
    const profile = (await owner("get", "", "limit").expect(200)).body.data;
    for (const [key, limit] of Object.entries(PROFESSIONAL_PROFILE_LIMITS)) {
      expect(profile[key]).toHaveLength(limit);
    }
  });
});

describe("professional profile publication", () => {
  it("requires affirmative consent, previews privately and returns indistinguishable missing profiles", async () => {
    const privateState = {
      visibility: "private",
      publicId: null,
      consentedAt: null,
    };
    expect(
      (await owner("get", "/visibility", "public").expect(200)).body.data,
    ).toEqual(privateState);
    await owner("put", "/visibility", "public").send({}).expect(400);
    await owner("put", "/visibility", "public")
      .send({ consent: false })
      .expect(400);
    await owner("put", "/visibility", "public")
      .send({ consent: true, publicId: randomUUID() })
      .expect(400);
    for (const id of [randomUUID(), (await lookup("public")).id, "%FF", ""]) {
      const response = await publicGet(id).expect(404);
      expect(response.body.error.message).toBe(
        "Public professional profile not found",
      );
      expect(response.headers["cache-control"]).toBe("no-store");
    }
    const preview = await owner("get", "/public-preview", "public").expect(200);
    expect(preview.body.data).toMatchObject({ name, headline: null });
    expect(
      (await owner("get", "/visibility", "public").expect(200)).body.data,
    ).toEqual(privateState);
  });

  it("publishes only the preview fields, leaves consent and scores independent, and revokes and rotates links", async () => {
    const { id, userId } = await lookup("public");
    await prisma.candidateResume.create({
      data: { candidateProfileId: id, content: Buffer.from("PRIVATE_RESUME") },
    });
    await prisma.supportTicket.create({
      data: {
        submissionKey: randomUUID(),
        ownerId: userId,
        name,
        email: email("public"),
        category: "support",
        subject: "PRIVATE_TICKET",
        message: "PRIVATE_MESSAGE",
      },
    });
    const run = await prisma.collectionRun.create({
      data: { candidateProfileId: id },
    });
    await prisma.repositoryEvidence.create({
      data: {
        candidateProfileId: id,
        collectionRunId: run.id,
        repoFullName: "private/repo",
        repoUrl: "https://evidence.example.test",
        detectedSignals: {},
        qualityScore: 1,
      },
    });
    const score = await prisma.candidateScore.create({
      data: {
        candidateProfileId: id,
        collectionRunId: run.id,
        role: "backend",
        overallScore: 64,
        confidenceLevel: "low",
        dataTrustScore: 40,
        componentBreakdown: {},
        evidenceSummary: {},
      },
    });
    const github = await prisma.platformAccount.create({
      data: {
        candidateProfileId: id,
        platform: "github",
        handle: "candidate",
        profileUrl:
          "https://github.com/candidate?token=PRIVATE_PLATFORM_URL_TOKEN",
        verificationToken: "PRIVATE_VERIFICATION_TOKEN",
      },
    });
    const getPreview = () => owner("get", "/public-preview", "public");
    expect((await getPreview().expect(200)).body.data.github).toBeNull();
    await prisma.platformAccount.update({
      where: { id: github.id },
      data: {
        isVerified: true,
        verifiedAt: new Date(0),
        proofId: randomUUID(),
        proofSource: "clerk",
        providerId: "fixture-github",
      },
    });

    await owner("put", "", "public")
      .send({
        headline: "Developer",
        portfolioUrl:
          "https://portfolio.example.test/?token=PRIVATE_QUERY#private",
        bio: "I build tools.",
        openToWork: true,
      })
      .expect(200);
    await owner("post", "/skills", "public").send({ name: "Rust" }).expect(201);
    await owner("post", "/education", "public").send(education).expect(201);
    const later = await owner("post", "/featured-projects", "public")
      .send({ ...project, name: "Later", displayOrder: 8 })
      .expect(201);
    await owner("post", "/featured-projects", "public")
      .send(project)
      .expect(201);

    const prepublish = (await getPreview().expect(200)).body.data;
    const publication = (
      await owner("put", "/visibility", "public")
        .send({ consent: true })
        .expect(200)
    ).body.data;
    expect(publication).toMatchObject({
      visibility: "public",
      publicId: expect.any(String),
      consentedAt: expect.any(String),
    });
    expect(
      (
        await owner("put", "/visibility", "public")
          .send({ consent: true })
          .expect(200)
      ).body.data,
    ).toEqual(publication);
    const published = await publicGet(publication.publicId)
      .expect(200)
      .expect("Cache-Control", "no-store")
      .expect("Referrer-Policy", "no-referrer")
      .expect("X-Robots-Tag", "noindex, nofollow, noarchive");
    expect(published.body.data).toEqual(prepublish);
    expect(published.body.data).toEqual(
      PublicProfessionalProfileSchema.parse(published.body.data),
    );
    expect(published.body.data).toMatchObject({
      portfolioUrl: "https://portfolio.example.test/",
      github: {
        handle: "candidate",
        url: "https://github.com/candidate",
        isVerified: true,
      },
      skills: [{ name: "Rust", source: "self_reported" }],
      featuredProjects: [{ name: "Demo" }, { name: "Later" }],
    });
    for (const hidden of [
      prefix,
      userId,
      id,
      github.id,
      later.body.data.id,
      "PRIVATE_",
      "evidence.example.test",
      "imageUrl",
      "completeness",
      "overallScore",
    ]) {
      expect(published.text).not.toContain(hidden);
    }
    expect(
      await prisma.candidateConsent.count({
        where: { candidateProfileId: id },
      }),
    ).toBe(0);
    expect(await findDiscoverableCandidateIds()).not.toContain(id);
    expect(
      await prisma.scorecardShare.count({ where: { candidateProfileId: id } }),
    ).toBe(0);
    expect(
      await prisma.candidateScore.findUnique({ where: { id: score.id } }),
    ).toEqual(score);

    await request(app)
      .put("/api/v1/candidate/consents")
      .set("authorization", "Bearer public")
      .send({
        consents: [
          { purpose: "data_collection", granted: true, policyVersion: "1.0.0" },
          {
            purpose: "recruiter_discovery",
            granted: true,
            policyVersion: "1.0.0",
          },
          {
            purpose: "scorecard_sharing",
            granted: true,
            policyVersion: "1.0.0",
          },
        ],
      })
      .expect(200);
    const consents = await prisma.candidateConsent.findMany({
      where: { candidateProfileId: id },
      orderBy: { id: "asc" },
    });
    expect(consents).toHaveLength(3);
    await owner("delete", "/visibility", "public").expect(200);
    await publicGet(publication.publicId).expect(404);
    expect(
      await prisma.candidateConsent.findMany({
        where: { candidateProfileId: id },
        orderBy: { id: "asc" },
      }),
    ).toEqual(consents);
    const publishAgain = (
      await owner("put", "/visibility", "public")
        .send({ consent: true })
        .expect(200)
    ).body.data;
    expect(publishAgain.publicId).not.toBe(publication.publicId);
    await publicGet(publication.publicId).expect(404);
    await publicGet(publishAgain.publicId).expect(200);
    await request(app)
      .delete(legacy)
      .set("authorization", "Bearer public")
      .expect(200);
    await publicGet(publishAgain.publicId).expect(404);
    expect(
      await prisma.candidateSkill.count({ where: { candidateProfileId: id } }),
    ).toBe(0);
  });

  it("keeps the owner profile readable and strips unsafe legacy fields from the preview", async () => {
    const { id } = await lookup("existing");
    await prisma.candidateProfile.update({
      where: { id },
      data: {
        bio: "<script>legacy</script>",
        location: "<img src=x>",
        portfolioUrl: "https://user:password@example.test/",
      },
    });
    const owned = await owner("get", "", "existing").expect(200);
    expect(owned.body.data).toMatchObject({
      imageUrl,
      portfolioUrl: null,
    });
    expect(owned.body.data.completeness.missingSections).toContain("links");
    const preview = await owner("get", "/public-preview", "existing").expect(
      200,
    );
    expect(preview.body.data).toMatchObject({
      bio: null,
      location: null,
      portfolioUrl: null,
    });
  });

  it("keeps withdrawal available after exhausting the write rate limit", async () => {
    const publish = () =>
      owner("put", "/visibility", "throttled").send({ consent: true });
    const first = await publish().expect(200);
    for (let attempt = 1; attempt < 60; attempt++) await publish().expect(200);
    const limited = await publish().expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(limited.headers["retry-after"]).toBeDefined();
    await owner("delete", "/visibility", "throttled").expect(200);
    await publicGet(first.body.data.publicId).expect(404);
  });
});
