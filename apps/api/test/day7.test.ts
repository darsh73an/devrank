import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ApiErrorResponseSchema,
  ApiSuccessResponseSchema,
  AuthMeResponseSchema,
  CandidateProfileSchema,
  DeveloperRoleSchema,
  ExperienceLevelSchema,
  PaginationMetaSchema,
  RecruiterInvitationSchema,
} from "@devrank/contracts";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createAdminRouter } from "../src/routes/admin";
import { createAuthRouter } from "../src/routes/auth";
import { createCandidateRouter } from "../src/routes/candidate";

const suffix = randomUUID();
const email = (label: string) => `day7-${suffix}-${label}@example.test`;
const clerkId = (label: string) => `day7-${suffix}-${label}`;
const auth = createRequireAuth({
  resolveToken: async (label) => ({
    userId: clerkId(label),
    email: email(label),
    name: null,
  }),
});
const app = express();
app.use(requestId, express.json());
app.use("/api/v1/auth", createAuthRouter(auth));
app.use("/api/v1/candidate", createCandidateRouter(auth));
app.use("/api/v1/admin", createAdminRouter(auth));
app.use(errorHandler);

const profilePath = "/api/v1/candidate/profile";
const invitationsPath = "/api/v1/admin/invitations";
const bearer = (label: string) => `Bearer ${label}`;
const profileResponse = ApiSuccessResponseSchema(CandidateProfileSchema);
const invitationResponse = ApiSuccessResponseSchema(RecruiterInvitationSchema);
const listResponse = ApiSuccessResponseSchema(
  RecruiterInvitationSchema.array(),
);

function expectError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const { error } = ApiErrorResponseSchema.parse(response.body);
  expect(error.code).toBe(code);
  expect(error.requestId).toBe(response.headers["x-request-id"]);
}

async function createInvitation(label: string, expiresInDays?: number) {
  const response = await request(app)
    .post(invitationsPath)
    .set("Authorization", bearer("admin"))
    .send({
      email: email(label).toUpperCase(),
      companyName: " Example Co ",
      expiresInDays,
    });
  expect(response.status).toBe(201);
  const { data } = invitationResponse.parse(response.body);
  expect(data.email).toBe(email(label));
  expect(data.companyName).toBe("Example Co");
  expect(data.token).toMatch(/^[a-f0-9]{48}$/);
  expect(data.acceptedAt).toBeNull();
  expect(Date.parse(data.expiresAt) - Date.parse(data.createdAt)).toBe(
    (expiresInDays ?? 7) * 86_400_000,
  );
  return data;
}

beforeAll(async () => {
  for (const label of ["candidate", "other"]) {
    await prisma.user.create({
      data: {
        clerkUserId: clerkId(label),
        email: email(label),
        candidateProfile: { create: { bio: label } },
      },
    });
  }
  await prisma.user.create({
    data: {
      clerkUserId: clerkId("admin"),
      email: email("admin"),
      role: "admin",
    },
  });
  await prisma.user.create({
    data: {
      clerkUserId: clerkId("recruiter"),
      email: email("recruiter"),
      role: "recruiter",
      recruiterProfile: { create: {} },
    },
  });
});

afterAll(async () => {
  const where = { clerkUserId: { startsWith: clerkId("") } };
  await prisma.auditLog.deleteMany({ where: { actor: where } });
  await prisma.recruiterInvitation.deleteMany({
    where: { email: { startsWith: `day7-${suffix}-` } },
  });
  await prisma.user.deleteMany({ where });
  await prisma.$disconnect();
  await pool.end();
});

describe("candidate profile", () => {
  it("returns the signed-in candidate's own contract-shaped profile", async () => {
    const response = await request(app)
      .get(profilePath)
      .set("Authorization", bearer("other"));
    expect(response.status).toBe(200);
    const { data, requestId } = profileResponse.parse(response.body);
    expect(response.body.data).toEqual(data);
    expect(requestId).toBe(response.headers["x-request-id"]);
    expect(data.bio).toBe("other");
    expect(data.targetRole).toBeNull();
  });

  it.each(
    DeveloperRoleSchema.options.map(
      (role, index) => [role, ExperienceLevelSchema.options[index]] as const,
    ),
  )(
    "persists %s and %s with all editable fields",
    async (targetRole, experienceLevel) => {
      const deploymentUrls = Array.from(
        { length: 5 },
        (_, index) => `https://example.test/${index}`,
      );
      const changes = {
        targetRole,
        experienceLevel,
        bio: "New bio",
        location: "Pune",
        portfolioUrl: "https://example.test",
        deploymentUrls,
      };
      const response = await request(app)
        .put(profilePath)
        .set("Authorization", bearer("candidate"))
        .send({
          ...changes,
          bio: " New bio ",
          userId: "another_user",
          collectionStatus: "completed",
        });
      expect(response.status).toBe(200);
      const { data } = profileResponse.parse(response.body);
      expect(data).toMatchObject({ ...changes, collectionStatus: "pending" });
      const read = await request(app)
        .get(profilePath)
        .set("Authorization", bearer("candidate"));
      expect(profileResponse.parse(read.body).data).toEqual(data);
      expect(
        await prisma.auditLog.findFirst({
          where: {
            actorUserId: data.userId,
            entityId: data.id,
            action: "candidate.profile_updated",
          },
        }),
      ).toMatchObject({
        metadata: { fields: expect.arrayContaining(Object.keys(changes)) },
      });
    },
  );

  it.each([
    { deploymentUrls: Array(6).fill("https://example.test") },
    { deploymentUrls: ["invalid"] },
    { deploymentUrls: ["ftp://example.test"] },
    { portfolioUrl: "invalid" },
    { deploymentUrls: ["https://user:secret@example.test/"] },
    { targetRole: "designer" },
    { experienceLevel: "invalid" },
  ])("rejects invalid updates %j", async (input) => {
    const response = await request(app)
      .put(profilePath)
      .set("Authorization", bearer("candidate"))
      .send(input);
    expectError(response, 400, "VALIDATION_ERROR");
  });

  it("persists ordered onboarding progress and keeps stale progress updates from rolling it back", async () => {
    const update = (body: Record<string, string>) =>
      request(app)
        .put(profilePath)
        .set("Authorization", bearer("other"))
        .send(body);
    const read = () =>
      request(app).get(profilePath).set("Authorization", bearer("other"));
    expect((await read().expect(200)).body.data.onboardingStep).toBe("role");
    await update({ onboardingStep: "profile" }).expect(409);
    await update({ onboardingStep: "evaluation", targetRole: "sde" }).expect(
      409,
    );
    await update({ onboardingStep: "invented" }).expect(400);
    await update({ onboardingStep: "profile", targetRole: "sde" }).expect(200);
    await update({
      onboardingStep: "platforms",
      portfolioUrl: "https://example.test",
    }).expect(200);
    await update({ onboardingStep: "verification" }).expect(200);
    await update({ onboardingStep: "resume" }).expect(200);
    await update({ onboardingStep: "projects" }).expect(200);
    await update({ onboardingStep: "consent" }).expect(200);
    await update({ onboardingStep: "evaluation" }).expect(200);
    await update({ onboardingStep: "profile", location: "Pune" }).expect(200);
    expect((await read().expect(200)).body.data).toMatchObject({
      onboardingStep: "evaluation",
      targetRole: "sde",
      deploymentUrls: [],
      location: "Pune",
    });
    await request(app)
      .put(profilePath)
      .send({ onboardingStep: "profile" })
      .expect(401);
  });

  it("supports partial updates and clearing nullable fields", async () => {
    const initial = await request(app)
      .put(profilePath)
      .set("Authorization", bearer("candidate"))
      .send({ location: "Mumbai", bio: "Before clearing" });
    expect(initial.status).toBe(200);
    const response = await request(app)
      .put(profilePath)
      .set("Authorization", bearer("candidate"))
      .send({ bio: null, experienceLevel: null, deploymentUrls: [] });
    expect(response.status).toBe(200);
    expect(profileResponse.parse(response.body).data).toMatchObject({
      bio: null,
      experienceLevel: null,
      deploymentUrls: [],
      location: "Mumbai",
    });
    const other = await request(app)
      .get(profilePath)
      .set("Authorization", bearer("other"));
    expect(profileResponse.parse(other.body).data.bio).toBe("other");
  });

  it.each(["recruiter", "admin", "incomplete"])(
    "forbids %s from reading or updating a profile",
    async (label) => {
      expectError(
        await request(app).get(profilePath).set("Authorization", bearer(label)),
        403,
        "FORBIDDEN",
      );
      expectError(
        await request(app)
          .put(profilePath)
          .set("Authorization", bearer(label))
          .send({}),
        403,
        "FORBIDDEN",
      );
    },
  );

  it("returns 404 when an onboarded candidate no longer has a profile", async () => {
    const missingProfileApp = express();
    missingProfileApp.use(requestId, express.json());
    missingProfileApp.use(
      "/api/v1/candidate",
      createCandidateRouter(
        createRequireAuth({
          resolveToken: async () => ({
            userId: clerkId("missing"),
            email: email("missing"),
            name: null,
          }),
          syncUser: async (identity) => ({
            id: "deleted_candidate",
            clerkUserId: identity.userId,
            email: identity.email,
            name: null,
            role: "candidate",
            onboardingComplete: true,
          }),
        }),
      ),
    );
    missingProfileApp.use(errorHandler);
    expectError(
      await request(missingProfileApp)
        .get(profilePath)
        .set("Authorization", bearer("missing")),
      404,
      "NOT_FOUND",
    );
    expectError(
      await request(missingProfileApp)
        .put(profilePath)
        .set("Authorization", bearer("missing"))
        .send({ bio: "new" }),
      404,
      "NOT_FOUND",
    );
  });
});

describe("admin recruiter invitations", () => {
  it.each([null, "candidate", "recruiter"])(
    "leaves a valid invitation uncreated for unauthorized caller %s",
    async (caller) => {
      const recipient = email(`forbidden-${caller ?? "anonymous"}`);
      const attempt = request(app).post(invitationsPath);
      if (caller) attempt.set("Authorization", bearer(caller));
      const response = await attempt.send({
        email: recipient,
        companyName: "Example Co",
        expiresInDays: 1,
      });
      expectError(
        response,
        caller ? 403 : 401,
        caller ? "FORBIDDEN" : "UNAUTHORIZED",
      );
      expect(
        await prisma.recruiterInvitation.count({ where: { email: recipient } }),
      ).toBe(0);
    },
  );

  it("creates and audits invitations with a default or explicit expiration", async () => {
    const first = await createInvitation("first");
    const second = await createInvitation("second", 3);
    const admin = await prisma.user.findUniqueOrThrow({
      where: { clerkUserId: clerkId("admin") },
    });
    expect(first.invitedByUserId).toBe(admin.id);
    expect(second.token).not.toBe(first.token);
    expect(
      await prisma.auditLog.findFirst({ where: { entityId: first.id } }),
    ).toMatchObject({
      actorUserId: admin.id,
      action: "admin.recruiter_invitation_created",
      metadata: null,
    });
    expectError(
      await request(app)
        .post(invitationsPath)
        .set("Authorization", bearer("admin"))
        .send({ email: first.email, companyName: first.companyName }),
      409,
      "CONFLICT",
    );
  });

  it.each([{ email: "invalid" }, { companyName: " " }, { expiresInDays: 91 }])(
    "rejects invalid invitation input %j",
    async (overrides) => {
      expectError(
        await request(app)
          .post(invitationsPath)
          .set("Authorization", bearer("admin"))
          .send({
            email: email("invalid"),
            companyName: "Example Co",
            ...overrides,
          }),
        400,
        "VALIDATION_ERROR",
      );
    },
  );

  it("returns paginated invitations in descending creation order with metadata", async () => {
    await createInvitation("page-one");
    await createInvitation("page-two");
    const defaultResponse = await request(app)
      .get(invitationsPath)
      .set("Authorization", bearer("admin"));
    expect(defaultResponse.status).toBe(200);
    const defaults = listResponse.parse(defaultResponse.body);
    const meta = PaginationMetaSchema.parse(defaults.meta);
    expect(meta).toMatchObject({ page: 1, limit: 20 });
    expect(meta.totalPages).toBe(Math.ceil(meta.total / 20));

    const pages = [];
    for (const page of [1, 2]) {
      const response = await request(app)
        .get(invitationsPath)
        .query({ page, limit: 1 })
        .set("Authorization", bearer("admin"));
      expect(response.status).toBe(200);
      const result = listResponse.parse(response.body);
      expect(result.meta).toMatchObject({ page, limit: 1 });
      expect(result.meta?.totalPages).toBe(result.meta?.total);
      expect(result.data).toHaveLength(1);
      pages.push(result.data[0]);
    }
    expect(pages[0].id).not.toBe(pages[1].id);
    expect(Date.parse(pages[0].createdAt)).toBeGreaterThanOrEqual(
      Date.parse(pages[1].createdAt),
    );
    const empty = await request(app)
      .get(invitationsPath)
      .query({ page: Number.MAX_SAFE_INTEGER, limit: 100 })
      .set("Authorization", bearer("admin"));
    expect(listResponse.parse(empty.body).data).toEqual([]);
    expectError(
      await request(app)
        .get(invitationsPath)
        .query({ page: 0, limit: 101 })
        .set("Authorization", bearer("admin")),
      400,
      "VALIDATION_ERROR",
    );
  });

  it("deletes and audits an unused invitation, then returns 404", async () => {
    const invitation = await createInvitation("delete");
    const path = `${invitationsPath}/${invitation.id}`;
    const response = await request(app)
      .delete(path)
      .set("Authorization", bearer("admin"));
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: { deleted: true, id: invitation.id },
    });
    expect(
      await prisma.auditLog.findFirst({
        where: {
          entityId: invitation.id,
          action: "admin.recruiter_invitation_deleted",
        },
      }),
    ).toMatchObject({ actorUserId: invitation.invitedByUserId });
    expectError(
      await request(app).delete(path).set("Authorization", bearer("admin")),
      404,
      "NOT_FOUND",
    );
    expectError(
      await request(app)
        .post("/api/v1/auth/role")
        .set("Authorization", bearer("delete"))
        .send({ role: "recruiter", invitationToken: invitation.token }),
      403,
      "FORBIDDEN",
    );
  });

  it("lets a new user redeem an admin invitation and forbids deleting it afterward", async () => {
    const invitation = await createInvitation("redeem");
    const response = await request(app)
      .post("/api/v1/auth/role")
      .set("Authorization", bearer("redeem"))
      .send({ role: "recruiter", invitationToken: invitation.token });
    expect(response.status).toBe(200);
    expect(
      ApiSuccessResponseSchema(AuthMeResponseSchema).parse(response.body).data,
    ).toMatchObject({
      role: "recruiter",
      onboardingComplete: true,
      recruiterProfile: { companyName: invitation.companyName },
    });
    expectError(
      await request(app)
        .delete(`${invitationsPath}/${invitation.id}`)
        .set("Authorization", bearer("admin")),
      409,
      "CONFLICT",
    );
    expect(
      await prisma.recruiterInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      }),
    ).toMatchObject({ acceptedAt: expect.any(Date) });
  });

  it("allows only one of concurrent redemption and deletion to succeed", async () => {
    const invitation = await createInvitation("race");
    const [redemption, deletion] = await Promise.all([
      request(app)
        .post("/api/v1/auth/role")
        .set("Authorization", bearer("race"))
        .send({ role: "recruiter", invitationToken: invitation.token }),
      request(app)
        .delete(`${invitationsPath}/${invitation.id}`)
        .set("Authorization", bearer("admin")),
    ]);
    if (redemption.status === 200) {
      expectError(deletion, 409, "CONFLICT");
      expect(
        await prisma.recruiterInvitation.findUniqueOrThrow({
          where: { id: invitation.id },
        }),
      ).toMatchObject({ acceptedAt: expect.any(Date) });
    } else {
      expectError(redemption, 403, "FORBIDDEN");
      expect(deletion.status).toBe(200);
      expect(
        await prisma.recruiterInvitation.findUnique({
          where: { id: invitation.id },
        }),
      ).toBeNull();
    }
  });

  it.each(["candidate", "recruiter", "incomplete"])(
    "forbids %s from all invitation routes",
    async (label) => {
      expectError(
        await request(app)
          .post(invitationsPath)
          .set("Authorization", bearer(label))
          .send({}),
        403,
        "FORBIDDEN",
      );
      expectError(
        await request(app)
          .get(invitationsPath)
          .set("Authorization", bearer(label)),
        403,
        "FORBIDDEN",
      );
      expectError(
        await request(app)
          .delete(`${invitationsPath}/missing`)
          .set("Authorization", bearer(label)),
        403,
        "FORBIDDEN",
      );
    },
  );
});
