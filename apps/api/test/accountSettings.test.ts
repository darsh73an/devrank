import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { pool, prisma } from "../src/db";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createAccountSettingsRouter } from "../src/routes/accountSettings";
import type { UserRole } from "../src/generated/prisma/client";

const prefix = `settings-${randomUUID()}`;
const identity = (label: string) => ({
  userId: `${prefix}-${label}`,
  name: `${label} settings fixture`,
  email: `${prefix}-${label}@example.test`,
});
const auth = createRequireAuth({
  resolveToken: async (token) => {
    if (token === "invalid")
      throw Object.assign(new Error("Invalid session"), { status: 401 });
    return identity(token);
  },
});
const app = express();
app.use(requestId, express.json());
app.use("/account", createAccountSettingsRouter(auth));
app.use(errorHandler);

const users: Record<string, string> = {};
beforeAll(async () => {
  for (const [label, role] of [
    ["owner", "candidate"],
    ["other", "candidate"],
    ["recruiter", "recruiter"],
    ["admin", "admin"],
    ["existing", "candidate"],
  ] as const satisfies readonly [string, UserRole][]) {
    const { userId: clerkUserId, email, name } = identity(label);
    const user = await prisma.user.create({
      data: {
        clerkUserId,
        email,
        name,
        role,
        ...(label === "owner" && {
          candidateProfile: {
            create: {
              headline: "Owner public headline",
              publicProfileId: "845a9214-e2c4-4e3a-8c0b-ceb56f8382e9",
              publicProfileConsentAt: new Date(),
              portfolioUrl:
                "https://owner.example.test/work?token=private-query#private-fragment",
              deploymentUrls: [
                "https://user:credential-secret@deploy.example.test",
              ],
              platformAccounts: {
                create: {
                  platform: "github",
                  handle: "owner-handle",
                  verificationToken: "private-platform-token",
                  manualStats: {
                    problemsSolved: 2,
                    private: "raw-extra-field",
                  },
                },
              },
              consents: {
                create: {
                  purpose: "data_collection",
                  granted: true,
                  policyVersion: "1",
                },
              },
            },
          },
        }),
        ...(label === "recruiter" && {
          recruiterProfile: { create: { companyName: "Recruiter company" } },
        }),
      },
    });
    users[label] = user.id;
  }
  await prisma.supportTicket.create({
    data: {
      ownerId: users.owner,
      submissionKey: randomUUID(),
      name: "Owner name",
      email: identity("owner").email,
      category: "Privacy and data requests",
      subject: "Owner ticket",
      message: "Owner request",
      replies: {
        create: [
          { administrator: true, message: "staff-only-export-fixture" },
          { administrator: false, message: "Owner follow-up" },
        ],
      },
    },
  });
  await prisma.auditLog.create({
    data: {
      actorUserId: users.owner,
      entityId: users.other,
      entityType: "internal",
      action: "internal-export-fixture",
    },
  });
});

afterAll(async () => {
  const actor = { clerkUserId: { startsWith: prefix } };
  await prisma.supportTicket.deleteMany({ where: { owner: actor } });
  await prisma.auditLog.deleteMany({ where: { actor } });
  await prisma.user.deleteMany({ where: actor });
  await prisma.$disconnect();
  await pool.end();
});

const get = (label: string, route = "notifications") =>
  request(app).get(`/account/${route}`).set("Authorization", `Bearer ${label}`);
const patch = (label: string, input: object) =>
  request(app)
    .patch("/account/notifications")
    .set("Authorization", `Bearer ${label}`)
    .send(input);

it("returns safe defaults for existing accounts without initializing a preferences row", async () => {
  const result = await get("existing")
    .expect(200)
    .expect("Cache-Control", "private, no-store");
  expect(result.body.data).toEqual({
    evaluationCompleted: false,
    evaluationFailed: false,
    recruiterApplicationUpdates: false,
    supportTicketReplies: false,
    recruitmentActivity: false,
    platformVerificationUpdates: false,
  });
  expect(
    await prisma.accountNotificationPreferences.findUnique({
      where: { userId: users.existing },
    }),
  ).toBeNull();
});

it("persists independently patched preferences across requests and owners", async () => {
  const results = await Promise.all([
    patch("owner", { evaluationCompleted: true }),
    patch("owner", { platformVerificationUpdates: true }),
  ]);
  expect(results.map(({ status }) => status)).toEqual([200, 200]);
  await patch("owner", {
    evaluationCompleted: false,
    recruitmentActivity: true,
  }).expect(200);
  const owner = await get("owner").expect(200);
  expect(owner.body.data).toMatchObject({
    evaluationCompleted: false,
    platformVerificationUpdates: true,
    recruitmentActivity: true,
  });
  expect(
    (await get("other").expect(200)).body.data.platformVerificationUpdates,
  ).toBe(false);
});

it("exposes only role-appropriate preferences and rejects a mixed unavailable update atomically", async () => {
  expect((await get("recruiter").expect(200)).body.data).toEqual({
    recruiterApplicationUpdates: false,
    supportTicketReplies: false,
    recruitmentActivity: false,
  });
  expect((await get("admin").expect(200)).body.data).toEqual({
    supportTicketReplies: false,
  });
  await patch("recruiter", {
    evaluationFailed: true,
    supportTicketReplies: true,
  }).expect(403);
  expect(
    (await get("recruiter").expect(200)).body.data.supportTicketReplies,
  ).toBe(false);
  await patch("admin", { supportTicketReplies: true }).expect(200);
  expect((await get("admin").expect(200)).body.data).toEqual({
    supportTicketReplies: true,
  });
});

it("rejects invalid types, empty updates, privilege fields and injected owner IDs", async () => {
  for (const input of [
    {},
    { supportTicketReplies: "true" },
    { role: "admin", supportTicketReplies: true },
    { userId: users.other, supportTicketReplies: true },
  ])
    await patch("existing", input).expect(400);
  expect(
    await prisma.accountNotificationPreferences.findUnique({
      where: { userId: users.existing },
    }),
  ).toBeNull();
  expect(
    await prisma.user.findUnique({
      where: { id: users.existing },
      select: { role: true },
    }),
  ).toEqual({ role: "candidate" });
});

it("requires authentication for preferences and exports, including on error responses", async () => {
  await request(app)
    .get("/account/notifications")
    .expect(401)
    .expect("Cache-Control", "private, no-store");
  await request(app)
    .patch("/account/notifications")
    .send({ supportTicketReplies: true })
    .expect(401);
  await get("invalid", "export")
    .expect(401)
    .expect("Cache-Control", "private, no-store");
});

it("exports the signed-in owner's allowlisted records and omits secrets, staff data and other users", async () => {
  const result = await get("owner", `export?userId=${users.other}`)
    .expect(200)
    .expect("Cache-Control", "private, no-store")
    .expect("X-Content-Type-Options", "nosniff")
    .expect("Content-Type", /application\/json/)
    .expect(
      "Content-Disposition",
      'attachment; filename="devrank-personal-data.json"',
    );
  expect(result.body).toMatchObject({
    account: { email: identity("owner").email, role: "candidate" },
    candidateProfile: {
      headline: "Owner public headline",
      portfolioUrl: "https://owner.example.test/work",
      deploymentUrls: [],
      platformAccounts: [
        { handle: "owner-handle", manualStats: { problemsSolved: 2 } },
      ],
      consents: [{ purpose: "data_collection", granted: true }],
    },
    supportTickets: [
      { subject: "Owner ticket", replies: [{ message: "Owner follow-up" }] },
    ],
  });
  for (const value of [
    users.other,
    identity("other").email,
    "Recruiter company",
    "private-platform-token",
    "credential-secret",
    "internal-export-fixture",
    "staff-only-export-fixture",
    "private-query",
    "private-fragment",
    "raw-extra-field",
    "845a9214-e2c4-4e3a-8c0b-ceb56f8382e9",
    "tokenHash",
    "submissionKey",
    "clerkUserId",
  ])
    expect(result.text).not.toContain(value);
  const other = await get("other", "export").expect(200);
  expect(other.body.candidateProfile).toBeNull();
  expect(other.body.supportTickets).toEqual([]);
  const recruiter = await get("recruiter", "export").expect(200);
  expect(recruiter.body.recruiterProfile.companyName).toBe("Recruiter company");
  const admin = await get("admin", "export").expect(200);
  expect(admin.body.supportTickets).toEqual([]);
  expect(admin.body.recruiterProfile).toBeNull();
});

it("rate limits exports per owner with a retry interval", async () => {
  for (let count = 0; count < 3; count++)
    await get("existing", "export").expect(200);
  const limited = await get("existing", "export")
    .expect(429)
    .expect("Retry-After", /^\d+$/);
  expect(limited.body.error.message).toBe(
    "Too many requests. Try again shortly.",
  );
  await get("other", "export").expect(200);
});

it("streams complete tied histories across pages without exposing keys", async () => {
  const { id: candidateProfileId } =
    await prisma.candidateProfile.findUniqueOrThrow({
      where: { userId: users.owner },
    });
  const createdAt = new Date();
  const rows = Array.from({ length: 300 }, (_, i) => ({
    id: randomUUID(),
    candidateProfileId,
    createdAt,
    completedAt: new Date(createdAt.getTime() + i),
  }));
  await prisma.collectionRun.createMany({ data: rows });
  await prisma.candidateScore.createMany({
    data: rows.map(({ id }, i) => ({
      collectionRunId: id,
      candidateProfileId,
      scoredAt: createdAt,
      role: "backend" as const,
      overallScore: i / 10,
      dataTrustScore: 1,
      confidenceLevel: "low",
      componentBreakdown: [],
      evidenceSummary: {},
    })),
  });
  const { body, text } = await get("owner", "export").expect(200);
  expect(
    new Set(
      body.candidateProfile.collectionRuns.map(
        (r: { completedAt: string }) => r.completedAt,
      ),
    ),
  ).toEqual(new Set(rows.map((r) => r.completedAt.toISOString())));
  expect(
    body.candidateProfile.candidateScores
      .map((r: { overallScore: number }) => r.overallScore)
      .sort((a: number, b: number) => a - b),
  ).toEqual(rows.map((_, i) => i / 10));
  expect(text).not.toContain(candidateProfileId);
  expect(text).not.toContain(rows[0].id);
});
