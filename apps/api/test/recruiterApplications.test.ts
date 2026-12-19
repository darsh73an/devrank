import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeAll, afterAll, it, expect } from "vitest";
import { createCandidateRouter } from "../src/routes/candidate";
import { createAdminRouter } from "../src/routes/admin";
import { createApplicantRouter } from "../src/routes/recruiterApplications";
import { createAuthRouter } from "../src/routes/auth";
import { createRequireAuth } from "../src/middleware/auth";
import { requestId } from "../src/middleware/requestId";
import { errorHandler } from "../src/middleware/errorHandler";
import { pool, prisma } from "../src/db";

const prefix = randomUUID();
const email = (name: string) => name + "-" + prefix + "@example.test";
const verifiedEmails = new Map<string, string>();
const auth = createRequireAuth({
  resolveToken: async (name) => ({
    userId: prefix + name,
    email:
      name === "unverified" ? null : (verifiedEmails.get(name) ?? email(name)),
    name: null,
  }),
});
const app = express();
app.use(requestId, express.json());
app.use("/candidate", createCandidateRouter(auth));
app.use("/apply", createApplicantRouter(auth));
app.use("/admin", createAdminRouter(auth));
app.use("/auth", createAuthRouter(auth));
app.use(errorHandler);
const input = {
  fullName: "Example Applicant",
  designation: "Talent lead",
  linkedin: "https://linkedin.com/in/example",
  companyName: "Example Hiring",
  website: "https://example.test",
  industry: "Software",
  size: "10–49",
  location: "Remote",
  companyLinkedin: "https://linkedin.com/company/example",
  roles: "Engineers",
  levels: "Senior",
  requirements: "Distributed systems",
  volume: "5–10",
  motivation: "Review opt-in assessments",
  terms: true,
  accurate: true,
};
const adminPath = "/admin/recruiter-applications";
const post = (url: string, name: string, data: object) =>
  request(app)
    .post(url)
    .set("Authorization", "Bearer " + name)
    .send(data);
const get = (url: string, name: string) =>
  request(app)
    .get(url)
    .set("Authorization", "Bearer " + name);
beforeAll(async () => {
  await prisma.user.create({
    data: {
      clerkUserId: prefix + "admin",
      email: email("admin"),
      role: "admin",
    },
  });
  await prisma.user.create({
    data: {
      clerkUserId: prefix + "recruiter",
      email: email("recruiter"),
      role: "recruiter",
      recruiterProfile: { create: { companyName: "Original Co" } },
    },
  });
});
afterAll(async () => {
  // The concurrent notification suite may hold an outbox row and need its
  // recipient. Finish outbox cleanup before locking users for cascade deletion.
  await prisma.notificationOutbox.deleteMany({
    where: { user: { clerkUserId: { startsWith: prefix } } },
  });
  await prisma.user.deleteMany({
    where: { clerkUserId: { startsWith: prefix } },
  });
  await prisma.$disconnect();
  await pool.end();
});
it("validates declarations, verified email, required fields, URLs and disallows identity overrides", async () => {
  expect((await post("/apply", "unverified", input)).status).toBe(403);
  for (const changes of [
    { email: email("admin") },
    { terms: false },
    { accurate: false },
    { location: " " },
    { website: "javascript:alert(1)" },
    { linkedin: "https://linkedin.com.evil.test/in/example" },
    { companyLinkedin: input.linkedin },
  ]) {
    expect(
      (await post("/apply", "invalid", { ...input, ...changes })).status,
    ).toBe(400);
  }
});
it("isolates pending applications and private reviews by subject and role", async () => {
  const replies = await Promise.all([
    post("/apply", "alice", input),
    post("/apply", "alice", input),
  ]);
  expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
  const id = replies.find((r) => r.status === 201)!.body.data.id;
  expect((await get("/apply/me?userId=" + id, "other")).body.data).toBeNull();
  expect((await get(adminPath, "alice")).status).toBe(403);
  expect((await get(adminPath + "/" + id, "other")).status).toBe(403);
  expect(
    (
      await post(adminPath + "/" + id + "/review", "alice", {
        status: "Approved",
      })
    ).status,
  ).toBe(403);
  expect(
    (await get(adminPath + "?status=Pending", "admin")).body.data.items.map(
      (i: { id: string }) => i.id,
    ),
  ).toContain(id);
  const note = "private review fixture";
  expect(
    (
      await post(adminPath + "/" + id + "/review", "admin", {
        status: "Rejected",
        reason: note,
      })
    ).status,
  ).toBe(200);
  const self = await get("/apply/me", "alice");
  expect(self.body.data.status).toBe("Rejected");
  expect(self.text).not.toContain(note);
  const detail = await get(adminPath + "/" + id, "admin");
  expect(detail.body.data.reviewNote).toBe(note);
  expect(detail.body.data.history).toHaveLength(2);
  expect(detail.body.data.invitation).toBeNull();
  expect((await post("/apply", "alice", input)).status).toBe(201);
});
it("serializes approval and acceptance, binds the invitation to the original subject and retains both work histories", async () => {
  const account = (await post("/auth/developer", "developer", {})).body.data;
  const profile = account.candidateProfile;
  const run = await prisma.collectionRun.create({
    data: { candidateProfileId: profile.id, status: "done" },
  });
  const snapshot = await prisma.platformSnapshot.create({
    data: {
      candidateProfileId: profile.id,
      collectionRunId: run.id,
      platform: "github",
      collectionMethod: "auto_fetched",
      rawPayload: { fixture: true },
      normalizedMetrics: {},
      trustWeight: 1,
    },
  });
  const score = await prisma.candidateScore.create({
    data: {
      candidateProfileId: profile.id,
      collectionRunId: run.id,
      role: "sde",
      overallScore: 70,
      confidenceLevel: "medium",
      dataTrustScore: 80,
      componentBreakdown: {},
      evidenceSummary: {},
    },
  });
  const recruiter = await prisma.recruiterProfile.findFirstOrThrow({
    where: { user: { clerkUserId: prefix + "recruiter" } },
  });
  const job = await prisma.jobPosting.create({
    data: {
      recruiterProfileId: recruiter.id,
      title: "Engineer",
      description: "Fixture job",
      targetRole: "sde",
    },
  });
  const entry = await prisma.pipelineEntry.create({
    data: {
      candidateProfileId: profile.id,
      jobPostingId: job.id,
      candidateScoreId: score.id,
    },
  });
  await prisma.accountNotificationPreferences.create({
    data: { userId: account.id, recruiterApplicationUpdates: true },
  });
  const id = (await post("/apply", "developer", input)).body.data.id;
  const review = () =>
    post(adminPath + "/" + id + "/review", "admin", { status: "Approved" });
  expect(
    (await Promise.all([review(), review()])).map((r) => r.status).sort(),
  ).toEqual([200, 409]);
  expect((await get("/auth/me", "developer")).body.data.role).toBe("candidate");
  const detail = (await get(adminPath + "/" + id, "admin")).body.data;
  let token = detail.invitation.token;
  expect(token).toMatch(/^[0-9a-f]{48}$/);
  const applicantEvents = await prisma.notificationOutbox.findMany({
    where: { userId: account.id },
    orderBy: { kind: "asc" },
    select: { kind: true, reference: true },
  });
  expect(applicantEvents).toEqual([
    { kind: "applicationApproved", reference: null },
    { kind: "invitationAvailable", reference: null },
  ]);
  expect(
    await prisma.notificationOutbox.findFirst({
      where: {
        user: { clerkUserId: prefix + "admin" },
        eventKey: "applicationSubmitted:" + id,
      },
      select: { kind: true, reference: true },
    }),
  ).toEqual({ kind: "applicationSubmitted", reference: id });
  expect((await get("/apply/me", "developer")).text).not.toContain(token);
  expect(JSON.stringify(detail.history)).not.toContain(token);
  const pending = await prisma.collectionRun.create({
    data: { candidateProfileId: profile.id },
  });
  await prisma.candidateConsent.create({
    data: {
      candidateProfileId: profile.id,
      purpose: "data_collection",
      granted: true,
      policyVersion: "1",
    },
  });
  await prisma.scorecardShare.create({
    data: {
      candidateProfileId: profile.id,
      candidateScoreId: score.id,
      tokenHash: profile.id,
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  const accept = (who: string) =>
    post("/auth/invitations/accept", who, { token, title: "Hiring manager" });
  expect((await accept("other")).status).toBe(403);
  expect((await accept("admin")).status).toBe(409);
  expect((await accept("recruiter")).status).toBe(409);
  verifiedEmails.set("developer", email("updated"));
  expect((await accept("developer")).status).toBe(403);
  verifiedEmails.set("other", email("developer"));
  expect((await accept("other")).status).toBe(403);
  verifiedEmails.delete("other");
  await get("/auth/me", "other");
  verifiedEmails.delete("developer");
  expect((await accept("developer")).status).toBe(403);
  expect((await get("/apply/me", "developer")).body.data.cancelled).toBe(true);
  const fresh = (await post("/apply", "developer", input)).body.data.id;
  await post(adminPath + "/" + fresh + "/review", "admin", {
    status: "Approved",
  });
  token = (await get(adminPath + "/" + fresh, "admin")).body.data.invitation
    .token;
  const collision = await prisma.recruiterProfile.create({
    data: { userId: account.id },
  });
  expect((await accept("developer")).status).toBe(409);
  expect(
    await prisma.scorecardShare.count({
      where: { candidateProfileId: profile.id },
    }),
  ).toBe(1);
  await prisma.recruiterProfile.delete({ where: { id: collision.id } });
  expect(
    (await Promise.all([accept("developer"), accept("developer")]))
      .map((r) => r.status)
      .sort(),
  ).toEqual([200, 409]);
  expect(
    await prisma.scorecardShare.count({
      where: { candidateProfileId: profile.id },
    }),
  ).toBe(0);
  expect(
    await prisma.candidateConsent.count({
      where: { candidateProfileId: profile.id, granted: true },
    }),
  ).toBe(0);
  expect(
    (
      await prisma.collectionRun.findUniqueOrThrow({
        where: { id: pending.id },
      })
    ).status,
  ).toBe("failed");
  expect((await get("/auth/me", "developer")).body.data).toMatchObject({
    role: "recruiter",
    candidateProfile: { id: profile.id },
    recruiterProfile: {
      companyName: input.companyName,
      title: "Hiring manager",
    },
  });
  expect(
    await prisma.platformSnapshot.findUnique({ where: { id: snapshot.id } }),
  ).toEqual(snapshot);
  expect(
    await prisma.pipelineEntry.findUnique({
      where: { id: entry.id },
      include: { candidateScore: true, jobPosting: true },
    }),
  ).toMatchObject({ candidateScore: score, jobPosting: job });
  expect((await get("/auth/me", "admin")).body.data.role).toBe("admin");
  expect(
    (await get("/auth/me", "recruiter")).body.data.recruiterProfile.id,
  ).toBe(recruiter.id);
  await get("/candidate/consents", "developer").expect(403);
  await request(app)
    .delete("/candidate/profile")
    .set("Authorization", "Bearer recruiter")
    .expect(403);
  await request(app)
    .delete("/candidate/profile")
    .set("Authorization", "Bearer developer")
    .expect(200);
  expect((await get("/auth/me", "developer")).body.data).toMatchObject({
    role: "recruiter",
    candidateProfile: null,
  });
});
it("reissues only expired or revoked invitations for approved applications", async () => {
  const id = (await post("/apply", "renew", input)).body.data.id;
  const renew = () =>
    post("/admin/invitations", "admin", { applicationId: id });
  expect((await renew()).status).toBe(409);
  await post(adminPath + "/" + id + "/review", "admin", { status: "Approved" });
  expect((await renew()).status).toBe(409);
  const previous = await prisma.recruiterInvitation.update({
    where: { applicationId: id },
    data: { expiresAt: new Date(0) },
  });
  expect((await get("/apply/me", "renew")).body.data.invitationState).toBe(
    "expired",
  );
  const replacement = await renew();
  expect(replacement.status).toBe(201);
  expect(replacement.body.data.token).not.toBe(previous.token);
  expect(
    (await post("/auth/invitations/accept", "renew", { token: previous.token }))
      .status,
  ).toBe(403);
});

it("limits cancellation to the owner and invalidates a revoked or replaced invitation", async () => {
  const id = (await post("/apply", "cancel", input)).body.data.id;
  await post(adminPath + "/" + id + "/review", "admin", { status: "Approved" });
  const previous = await prisma.recruiterInvitation.findUniqueOrThrow({
    where: { applicationId: id },
  });
  await request(app)
    .delete("/admin/invitations/" + previous.id)
    .set("Authorization", "Bearer admin")
    .expect(200);
  expect((await get("/apply/me", "cancel")).body.data.invitationState).toBe(
    "revoked",
  );
  const replacement = await post("/admin/invitations", "admin", {
    applicationId: id,
  });
  expect(replacement.status).toBe(201);
  expect((await post("/apply/" + id + "/cancel", "other", {})).status).toBe(
    404,
  );
  expect((await post("/apply/" + id + "/cancel", "cancel", {})).status).toBe(
    200,
  );
  expect(
    (
      await post("/auth/invitations/accept", "cancel", {
        token: replacement.body.data.token,
      })
    ).status,
  ).toBe(403);
  expect((await post("/apply", "cancel", input)).status).toBe(201);
});
it("returns a bounded retry time after repeated authenticated attempts", async () => {
  for (let attempt = 0; attempt < 20; attempt++) {
    expect(
      (await post("/auth/invitations/accept", "limited", { token: "fixture" }))
        .status,
    ).toBe(403);
  }
  const response = await post("/auth/invitations/accept", "limited", {
    token: "fixture",
  });
  expect(response.status).toBe(429);
  expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
  expect(response.body.error.code).toBe("RATE_LIMITED");
});
