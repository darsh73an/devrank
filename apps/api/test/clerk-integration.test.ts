import { deletionKey } from "../src/services/accountDeletion";
import express from "express";
import { createPlatformRouter } from "../src/routes/platforms";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { Webhook } from "svix";
import { afterAll, expect, it } from "vitest";
import { app } from "../src/index";
import { prisma } from "../src/db";
const subject = `r1-${randomUUID()}`;
const secret =
  "whsec_" + Buffer.from("disposable-integration-secret").toString("base64");
const base = Date.now();
function send(data: unknown, id = randomUUID(), modify = false) {
  process.env.CLERK_WEBHOOK_SECRET = secret;
  const payload = JSON.stringify(data);
  const now = new Date();
  return request(app)
    .post("/api/v1/webhooks/clerk")
    .set("Content-Type", "application/json")
    .set("svix-id", id)
    .set("svix-timestamp", String(Math.floor(now.getTime() / 1000)))
    .set("svix-signature", new Webhook(secret).sign(id, now, payload))
    .send(payload + (modify ? " " : ""));
}
afterAll(async () => {
  await prisma.user.deleteMany({ where: { clerkUserId: subject } });
  await prisma.clerkSyncState.deleteMany({
    where: { subject: { in: [subject, deletionKey(subject)] } },
  });
});
it("persists signed updates, concurrent duplicates, stale events and terminal deletion through the default application", async () => {
  const user = await prisma.user.create({
    data: { clerkUserId: subject, name: "Original" },
  });
  const event = {
    type: "user.updated",
    timestamp: base,
    data: { id: subject, first_name: "New", last_name: "Name" },
  };
  expect((await send(event, randomUUID(), true)).status).toBe(400);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
  ).toBe("Original");
  const id = randomUUID();
  const responses = await Promise.all([send(event, id), send(event, id)]);
  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
  ).toBe("New Name");
  expect(
    (
      await send({
        ...event,
        timestamp: base - 1,
        data: { id: subject, first_name: "Stale" },
      })
    ).status,
  ).toBe(200);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
  ).toBe("New Name");
  expect(
    (
      await send({
        type: "user.deleted",
        timestamp: base + 1,
        data: { id: subject },
      })
    ).status,
  ).toBe(200);
  expect((await send({ ...event, timestamp: base + 2 })).status).toBe(200);
  expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
  expect(
    (
      await prisma.clerkSyncState.findUniqueOrThrow({
        where: { subject: deletionKey(subject) },
      })
    ).deleted,
  ).toBe(true);
  expect((await request(app).get("/health")).status).toBe(200);
  expect((await send({ type: "user.updated", data: {} })).status).toBe(400);
});

it("reconciles provider removal and preserves deliberate disconnect across later deliveries", async () => {
  const identity = `r1-github-${randomUUID()}`;
  const user = await prisma.user.create({ data: { clerkUserId: identity } });
  const profile = await prisma.candidateProfile.create({
    data: { userId: user.id },
  });
  const external = [
    {
      provider: "oauth_github",
      provider_user_id: "synthetic-42",
      username: "synthetic-r1",
      verification: { status: "verified" },
    },
  ];
  const update = (offset: number, accounts?: typeof external) =>
    send({
      type: "user.updated",
      timestamp: base + offset,
      data: {
        id: identity,
        ...(accounts !== undefined && { external_accounts: accounts }),
      },
    });
  const account = () =>
    prisma.platformAccount.findUnique({
      where: {
        candidateProfileId_platform: {
          candidateProfileId: profile.id,
          platform: "github",
        },
      },
    });
  try {
    expect((await update(1, external)).status).toBe(200);
    expect(await account()).toMatchObject({
      isVerified: true,
      providerId: "synthetic-42",
      proofSource: "clerk",
    });
    expect((await update(2)).status).toBe(200);
    expect(await account()).toMatchObject({ isVerified: true });
    expect((await update(3, [])).status).toBe(200);
    expect(await account()).toMatchObject({
      isVerified: false,
      lastSyncedAt: null,
    });
    expect((await update(4, external)).status).toBe(200);
    expect(await account()).toMatchObject({ isVerified: true });
    const platformApp = express();
    platformApp.use(requestId, express.json(), (req, _res, next) => {
      req.authUser = {
        id: user.id,
        clerkUserId: identity,
        role: "candidate",
        onboardingComplete: true,
        email: null,
        name: null,
        verifiedGithubHandle: "synthetic-r1",
        githubProviderId: "synthetic-42",
      };
      next();
    });
    platformApp.use(createPlatformRouter());
    platformApp.use(errorHandler);
    expect((await request(platformApp).delete("/github")).status).toBe(200);
    expect((await update(5, external)).status).toBe(200);
    expect(await account()).toBeNull();
    expect(
      (
        await request(platformApp)
          .put("/")
          .send({ platform: "github", handle: "synthetic-r1" })
      ).status,
    ).toBe(200);
    expect(await account()).toMatchObject({
      isVerified: true,
      providerId: "synthetic-42",
    });
    const changed = [
      {
        ...external[0],
        provider_user_id: "synthetic-43",
        username: "synthetic-renamed",
      },
    ];
    expect((await update(6, changed)).status).toBe(200);
    expect(await account()).toMatchObject({
      handle: "synthetic-renamed",
      providerId: "synthetic-43",
      isVerified: true,
    });
    expect(
      (
        await send({
          type: "user.updated",
          timestamp: base + 7,
          data: {
            id: identity,
            external_accounts: [{ provider: "oauth_github" }],
          },
        })
      ).status,
    ).toBe(200);
    expect(await account()).toMatchObject({
      isVerified: true,
      providerId: "synthetic-43",
    });
    expect((await update(4, external)).status).toBe(200);
    expect(await account()).toMatchObject({ providerId: "synthetic-43" });
    const current = await account();
    await prisma.platformAccount.update({
      where: { id: current!.id },
      data: { proofSource: "challenge", providerId: null },
    });
    expect((await update(8, [])).status).toBe(200);
    expect(await account()).toMatchObject({
      isVerified: true,
      proofSource: "challenge",
    });
    expect(
      (
        await prisma.candidateProfile.findUniqueOrThrow({
          where: { id: profile.id },
        })
      ).githubDisconnected,
    ).toBe(false);
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.clerkSyncState.deleteMany({ where: { subject: identity } });
  }
});

it("rolls back delivery receipt on a database failure and accepts the same delivery on retry", async () => {
  const identity = `r1-rollback-${randomUUID()}`;
  const user = await prisma.user.create({
    data: { clerkUserId: identity, name: "Before" },
  });
  const id = randomUUID();
  const event = {
    type: "user.updated",
    timestamp: base,
    data: { id: identity, first_name: "After" },
  };
  // A real database constraint failure after the user write forces the entire transaction back.
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "ClerkSyncState" ADD CONSTRAINT "r1_rollback_fixture" CHECK ("subject" <> '${identity}')`,
  );
  try {
    expect((await send(event, id)).status).toBe(500);
    expect(await prisma.clerkDelivery.findUnique({ where: { id } })).toBeNull();
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
    ).toBe("Before");
  } finally {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "ClerkSyncState" DROP CONSTRAINT "r1_rollback_fixture"',
    );
  }
  try {
    expect((await send(event, id)).status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
    ).toBe("After");
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.clerkSyncState.deleteMany({ where: { subject: identity } });
  }
});

it.each([
  "missing",
  "expired",
  "invalid",
  "malformed-json",
  "malformed-fields",
])(
  "rejects %s on the default route without changing persisted identity",
  async (kind) => {
    const identity = `r1-invalid-${randomUUID()}`;
    const user = await prisma.user.create({
      data: { clerkUserId: identity, name: "Preserved" },
    });
    process.env.CLERK_WEBHOOK_SECRET = secret;
    const body =
      kind === "malformed-json"
        ? "{"
        : JSON.stringify({
            type: "user.updated",
            timestamp: base,
            data: {
              id: identity,
              first_name: kind === "malformed-fields" ? 42 : "Unwanted",
            },
          });
    const date = new Date(Date.now() - (kind === "expired" ? 600_000 : 0));
    const id = randomUUID();
    try {
      let call = request(app)
        .post("/api/v1/webhooks/clerk")
        .set("Content-Type", "application/json");
      if (kind !== "missing")
        call = call
          .set("svix-id", id)
          .set("svix-timestamp", String(Math.floor(date.getTime() / 1000)))
          .set(
            "svix-signature",
            kind === "invalid"
              ? "v1,invalid"
              : new Webhook(secret).sign(id, date, body),
          );
      expect((await call.send(body)).status).toBe(400);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
      ).toBe("Preserved");
      expect(
        await prisma.clerkDelivery.findUnique({ where: { id } }),
      ).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  },
);

it("keeps the JSON parser active for unrelated routes", async () => {
  const response = await request(app)
    .post("/api/v1/auth/invitations/accept")
    .set("Content-Type", "application/json")
    .send("{");
  expect(response.status).toBe(400);
  expect(response.body.error.message).toContain("invalid JSON");
});

it("uses event time to order updates sharing an object version", async () => {
  const identity = `r1-tie-${randomUUID()}`;
  const user = await prisma.user.create({ data: { clerkUserId: identity } });
  const event = (timestamp: number, name: string) => ({
    type: "user.updated",
    timestamp,
    data: { id: identity, updated_at: base, first_name: name },
  });
  try {
    expect((await send(event(base + 2, "Newest"))).status).toBe(200);
    expect((await send(event(base + 1, "Older"))).status).toBe(200);
    expect((await send(event(base + 2, "Ambiguous"))).status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
    ).toBe("Newest");
    expect((await send(event(base + 3, "Later"))).status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name,
    ).toBe("Later");
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.clerkSyncState.deleteMany({ where: { subject: identity } });
  }
});

it("revokes GitLab proof on signed disconnect and ignores stale deliveries", async () => {
  const identity = "gitlab-" + randomUUID();
  const user = await prisma.user.create({
    data: {
      clerkUserId: identity,
      candidateProfile: {
        create: {
          platformAccounts: {
            create: {
              platform: "gitlab",
              handle: "alice",
              providerId: "911",
              proofId: randomUUID(),
              proofSource: "clerk",
              verifiedAt: new Date(),
              isVerified: true,
            },
          },
        },
      },
    },
    include: { candidateProfile: true },
  });
  const where = { candidateProfileId: user.candidateProfile!.id };
  const linked = [
    {
      provider: "oauth_gitlab",
      provider_user_id: "911",
      username: "alice",
      verification: { status: "verified" },
    },
  ];
  const update = (offset: number, accounts: typeof linked) =>
    send({
      type: "user.updated",
      timestamp: base + offset,
      data: { id: identity, external_accounts: accounts },
    });
  try {
    expect((await update(1, linked)).status).toBe(200);
    await send({
      type: "user.updated",
      timestamp: base + 2,
      data: { id: identity, external_accounts: [{ provider: "oauth_gitlab" }] },
    });
    expect(await prisma.platformAccount.findFirst({ where })).toMatchObject({
      isVerified: true,
    });
    expect((await update(3, [])).status).toBe(200);
    await update(2, linked);
    expect(await prisma.platformAccount.findFirst({ where })).toMatchObject({
      isVerified: false,
      ownershipEndedAt: expect.any(Date),
    });
    await prisma.platformAccount.deleteMany({ where });
    await update(4, linked);
    expect(await prisma.platformAccount.count({ where })).toBe(0);
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.clerkSyncState.deleteMany({ where: { subject: identity } });
  }
});

it("revokes GitLab proof when a replacement Clerk connection arrives before its disconnect", async () => {
  const subject = "gitlab-" + randomUUID();
  const user = await prisma.user.create({
    data: { clerkUserId: subject, candidateProfile: { create: {} } },
    include: { candidateProfile: true },
  });
  const where = { candidateProfileId: user.candidateProfile!.id };
  const handle = "lab_" + randomUUID().slice(0, 8);
  let externalAccountId = "eac_first";
  const platform = express().use(
    requestId,
    express.json(),
    (req, _res, next) => {
      req.authUser = {
        id: user.id,
        clerkUserId: subject,
        role: "candidate",
        onboardingComplete: true,
        name: null,
        email: null,
        clerkUpdatedAtMs: base + 3,
        gitlab: { handle, providerId: "78123", externalAccountId },
      };
      next();
    },
    createPlatformRouter(),
    errorHandler,
  );
  const link = async () => {
    const res = await request(platform)
      .put("/")
      .send({ platform: "gitlab", handle })
      .expect(200);
    expect(res.body.data.isVerified).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain(externalAccountId);
    return prisma.platformAccount.findFirstOrThrow({ where });
  };
  const update = (offset: number, connection?: string) =>
    send({
      type: "user.updated",
      timestamp: base + offset,
      data: {
        id: subject,
        external_accounts: connection
          ? [
              {
                id: connection,
                provider: "oauth_gitlab",
                provider_user_id: "78123",
                username: handle,
                verification: { status: "verified" },
              },
            ]
          : [],
      },
    }).expect(200);
  try {
    const original = await link();
    await update(1, externalAccountId);
    expect((await link()).proofId).toBe(original.proofId);
    externalAccountId = "eac_second";
    await update(3, externalAccountId);
    await update(2);
    expect(await prisma.platformAccount.findFirst({ where })).toMatchObject({
      isVerified: false,
      ownershipEndedAt: expect.any(Date),
      lastSyncedAt: null,
    });
    const renewed = await link();
    expect(renewed.proofId).not.toBe(original.proofId);
    externalAccountId = "eac_third";
    expect((await link()).proofId).not.toBe(renewed.proofId);
  } finally {
    await prisma.auditLog.deleteMany({ where: { actorUserId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.clerkSyncState.deleteMany({ where: { subject } });
  }
});
