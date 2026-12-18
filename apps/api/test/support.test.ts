import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { expect, it, afterAll } from "vitest";
import { createSupportRouter } from "../src/routes/support";
import { createRequireAuth } from "../src/middleware/auth";
import { requestId } from "../src/middleware/requestId";
import { errorHandler } from "../src/middleware/errorHandler";
import { prisma, pool } from "../src/db";
const prefix = randomUUID();
const auth = createRequireAuth({
  resolveToken: async (token) => ({
    userId: prefix + token,
    name: token,
    email: prefix + token + "@example.test",
  }),
});
const app = express();
app.use(requestId, express.json());
app.use("/support", createSupportRouter(auth));
app.use("/admin/support", createSupportRouter(auth, true));
app.use(errorHandler);
const input = {
  subject: prefix,
  name: "Sample",
  email: "guest@example.test",
  category: "Technical issues",
  message: "<script>example</script>",
  submissionKey: randomUUID(),
};
afterAll(async () => {
  await prisma.supportTicket.deleteMany({ where: { subject: prefix } });
  await prisma.auditLog.deleteMany({
    where: { actor: { clerkUserId: prefix + "staff" } },
  });
  await prisma.user.deleteMany({
    where: { clerkUserId: { startsWith: prefix } },
  });
  await prisma.$disconnect();
  await pool.end();
});
it("keeps guest and account tickets separate and serializes retries", async () => {
  await request(app)
    .post("/support")
    .send({ ...input, subject: " " })
    .expect(400);
  const guest = await request(app).post("/support").send(input).expect(201);
  await request(app)
    .get("/support/" + guest.body.data.reference)
    .expect(401);
  const send = () =>
    request(app)
      .post("/support")
      .set("Authorization", "Bearer owner")
      .send(input)
      .expect(201);
  const [a, b] = await Promise.all([send(), send()]);
  expect(a.body.data).toEqual(b.body.data);
  const ref = a.body.data.reference;
  const url = "/support/" + ref,
    admin = "/admin/support/" + ref;
  await request(app)
    .get("/support/" + guest.body.data.reference)
    .set("Authorization", "Bearer owner")
    .expect(404);
  await request(app).get(url).set("Authorization", "Bearer other").expect(404);
  await request(app)
    .patch(admin)
    .set("Authorization", "Bearer owner")
    .send({ priority: "Urgent" })
    .expect(403);
  await prisma.user.create({
    data: { clerkUserId: prefix + "staff", role: "admin" },
  });
  await request(app)
    .post(admin + "/replies")
    .set("Authorization", "Bearer staff")
    .send({ message: "Review complete" })
    .expect(200);
  await request(app)
    .post(url + "/replies")
    .set("Authorization", "Bearer owner")
    .send({ message: "Thank you" })
    .expect(200);
  await request(app)
    .patch(admin)
    .set("Authorization", "Bearer staff")
    .send({ priority: "High", status: "Resolved" })
    .expect(200);
  const detail = await request(app)
    .get(url)
    .set("Authorization", "Bearer owner")
    .expect(200);
  expect(detail.body.data).not.toHaveProperty("priority");
  expect(detail.body.data.replies).toHaveLength(2);
  await request(app)
    .post(url + "/replies")
    .set("Authorization", "Bearer owner")
    .send({ message: "again" })
    .expect(404);
  const list = await request(app)
    .get("/admin/support")
    .query({
      q: prefix,
      status: "Resolved",
      priority: "High",
      category: "Technical issues",
    })
    .set("Authorization", "Bearer staff")
    .expect(200);
  expect(list.body.data.total).toBe(1);
  expect(list.body.data.tickets[0].email).toBe(prefix + "owner@example.test");
  expect(
    (
      await request(app)
        .get("/admin/support")
        .query({ q: prefix, page: 2 })
        .set("Authorization", "Bearer staff")
    ).body.data.tickets,
  ).toEqual([]);
  expect(await prisma.auditLog.count({ where: { entityId: ref } })).toBe(2);
  for (let i = 0; i < 6; i++)
    await request(app)
      .post("/support")
      .set("Authorization", "Bearer limited")
      .send(input)
      .expect(201);
  await request(app)
    .post("/support")
    .set("Authorization", "Bearer limited")
    .send(input)
    .expect(429);
});

it("uses separate guest buckets only for addresses supplied by a trusted proxy peer", async () => {
  const proxied = express();
  proxied.set("trust proxy", "127.0.0.1/32");
  proxied.use(
    requestId,
    express.json(),
    createSupportRouter(auth),
    errorHandler,
  );
  const prefix = "2001:db8:" + randomUUID().slice(0, 4);
  const submit = (address: string) =>
    request(proxied).post("/").set("X-Forwarded-For", address).send(input);
  for (let attempt = 0; attempt < 6; attempt++)
    await submit(`${prefix}::1`).expect(201);
  await submit(`2001:db8::99, ${prefix}::1`).expect(429);
  await submit(`${prefix}::2`).expect(201);
});

it("checks the snapshot owner and component before opening a review ticket", async () => {
  const profile = await prisma.candidateProfile.create({
    data: { user: { create: { clerkUserId: prefix + "review" } } },
  });
  const run = await prisma.collectionRun.create({
    data: { candidateProfileId: profile.id, status: "done" },
  });
  const score = await prisma.candidateScore.create({
    data: {
      candidateProfileId: profile.id,
      collectionRunId: run.id,
      role: "sde",
      overallScore: 64,
      confidenceLevel: "medium",
      dataTrustScore: 65,
      componentBreakdown: [{ key: "apiProjects" }],
      evidenceSummary: {},
    },
  });
  const report = (actor: string, component = "apiProjects") =>
    request(app)
      .post("/support")
      .set("Authorization", "Bearer " + actor)
      .send({ ...input, scoreId: score.id, component });
  await report("other").expect(404);
  await report("review", "unknown").expect(404);
  const response = await report("review").expect(201);
  expect(
    (
      await prisma.supportTicket.findUniqueOrThrow({
        where: { reference: response.body.data.reference },
      })
    ).message,
  ).toContain(score.id);
  expect(
    await prisma.candidateScore.findUnique({ where: { id: score.id } }),
  ).toEqual(score);
});
