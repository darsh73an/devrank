import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, expect, it, vi } from "vitest";
import { pool, prisma } from "../src/db";
import type { UserRole } from "../src/generated/prisma/client";
import { createRequireAuth } from "../src/middleware/auth";
import { errorHandler } from "../src/middleware/errorHandler";
import { requestId } from "../src/middleware/requestId";
import { createNotificationsRouter } from "../src/routes/notifications";
import { createSupportRouter } from "../src/routes/support";
import {
  deliverNotifications,
  pruneNotifications,
  stageNotification,
} from "../src/services/notifications";

const prefix = randomUUID();
const auth = createRequireAuth({
  resolveToken: async (token) => ({
    userId: prefix + token,
    name: null,
    email: prefix + token + "@example.test",
  }),
});
const server = express();
server.use(requestId, express.json());
server.use("/notifications", createNotificationsRouter(auth));
server.use("/support", createSupportRouter(auth));
server.use("/admin/support", createSupportRouter(auth, true));
server.use(errorHandler);

const settings = {
  evaluationCompleted: true,
  evaluationFailed: true,
  supportTicketReplies: true,
};
async function account(
  role: UserRole = "candidate",
  preferences?: typeof settings,
) {
  const token = randomUUID();
  const user = await prisma.user.create({
    data: {
      clerkUserId: prefix + token,
      email: prefix + token + "@example.test",
      role,
      ...(preferences && { notificationPreferences: { create: preferences } }),
    },
  });
  return { token, id: user.id };
}

const api = request(server);
const call = (token: string, method: "get" | "patch" | "delete", suffix = "") =>
  api[method]("/notifications" + suffix).set(
    "Authorization",
    "Bearer " + token,
  );
const stage = (userId: string, key: string) =>
  prisma.$transaction((tx) =>
    stageNotification(tx, "evaluationCompleted", key, { userId }),
  );
const records = (userId: string) =>
  prisma.notification.findMany({ where: { userId } });

afterAll(async () => {
  await prisma.supportTicket.deleteMany({ where: { subject: prefix } });
  await prisma.auditLog.deleteMany({
    where: { actor: { clerkUserId: { startsWith: prefix } } },
  });
  await prisma.user.deleteMany({
    where: { clerkUserId: { startsWith: prefix } },
  });
  await prisma.$disconnect();
  await pool.end();
});

it("delivers committed events exactly once across concurrent producers and consumers, even after deletion", async () => {
  const owner = await account("candidate", settings);
  await expect(
    prisma.$transaction(async (tx) => {
      await stageNotification(tx, "evaluationCompleted", "rolled-back", {
        userId: owner.id,
      });
      throw new Error("Business transaction rolled back");
    }),
  ).rejects.toThrow("rolled back");
  await Promise.all([stage(owner.id, "run"), stage(owner.id, "run")]);
  const claimTime = new Date(Date.now() + 100);
  await Promise.all([
    deliverNotifications(prisma, claimTime),
    deliverNotifications(prisma, claimTime),
  ]);
  const list = await call(owner.token, "get").expect(200);
  expect(list.headers["cache-control"]).toBe("private, no-store");
  expect(list.body.data.items).toEqual([
    {
      id: expect.any(String),
      category: "evaluation",
      title: "Evaluation completed",
      message: "Your evaluation results are ready to review.",
      destination: "/candidate/dashboard",
      createdAt: expect.any(String),
      readAt: null,
    },
  ]);
  await call(owner.token, "delete", "/" + list.body.data.items[0].id).expect(
    200,
  );
  await stage(owner.id, "run");
  await deliverNotifications(prisma, new Date(Date.now() + 100));
  expect(await records(owner.id)).toEqual([]);
});

it("validates pagination, orders cursor pages, and filters by category and read status", async () => {
  const owner = await account("candidate", settings);
  await Promise.all([stage(owner.id, "one"), stage(owner.id, "two")]);
  await prisma.$transaction((tx) =>
    stageNotification(
      tx,
      "ticketStaffReply",
      "reply",
      { userId: owner.id },
      randomUUID(),
    ),
  );
  await deliverNotifications(prisma, new Date(Date.now() + 100));

  for (const query of [
    "limit=31",
    "cursor=/",
    "status=private",
    "category=unknown",
    "userId=another",
    "limit=1&limit=2",
  ])
    await call(owner.token, "get", "?" + query).expect(400);
  const first = (
    await call(owner.token, "get", "?category=evaluation&limit=1").expect(200)
  ).body.data;
  const next = (
    await call(
      owner.token,
      "get",
      "?category=evaluation&limit=1&cursor=" +
        encodeURIComponent(first.nextCursor),
    ).expect(200)
  ).body.data;
  expect(first.items).toHaveLength(1);
  expect(next.items).toHaveLength(1);
  expect(next.items[0].id).not.toBe(first.items[0].id);
  expect(next.nextCursor).toBeNull();

  const read = "/" + first.items[0].id + "/read";
  expect(
    (await call(owner.token, "patch", read).expect(200)).body.data.changed,
  ).toBe(1);
  expect(
    (await call(owner.token, "patch", read).expect(200)).body.data.changed,
  ).toBe(0);
  const readList = (await call(owner.token, "get", "?status=read").expect(200))
    .body.data.items;
  expect(readList).toHaveLength(1);
  expect(readList[0].readAt).toBeTruthy();
  expect(
    (
      await call(
        owner.token,
        "get",
        "?status=unread&category=evaluation",
      ).expect(200)
    ).body.data.items,
  ).toHaveLength(1);
  expect(
    (await call(owner.token, "get", "/unread-count").expect(200)).body.data
      .unreadCount,
  ).toBe(2);
  expect(
    (await call(owner.token, "patch", "/read-all").expect(200)).body.data
      .changed,
  ).toBe(2);
  expect(
    (await call(owner.token, "get", "/unread-count").expect(200)).body.data
      .unreadCount,
  ).toBe(0);
  expect(
    (await call(owner.token, "get", "?status=unread").expect(200)).body.data
      .items,
  ).toEqual([]);
});

it("requires authentication and isolates each operation from other accounts including staff", async () => {
  const owner = await account("candidate", settings);
  const staff = await account("admin", settings);
  const outsider = await account("recruiter", settings);
  await stage(owner.id, "owner");
  await deliverNotifications(prisma, new Date(Date.now() + 100));
  const [notification] = await records(owner.id);
  for (const [method, path] of [
    ["get", ""],
    ["get", "/unread-count"],
    ["patch", "/read-all"],
    ["patch", "/" + notification.id + "/read"],
    ["delete", "/" + notification.id],
  ] as const)
    await api[method]("/notifications" + path).expect(401);
  await call(staff.token, "patch", "/" + notification.id + "/read").expect(404);
  await call(staff.token, "delete", "/" + notification.id).expect(404);
  expect(
    (await call(outsider.token, "patch", "/read-all").expect(200)).body.data
      .changed,
  ).toBe(0);
  expect(
    (await call(staff.token, "get", "?category=evaluation").expect(200)).body
      .data.items,
  ).toEqual([]);
  expect(
    (await call(owner.token, "get", "/unread-count").expect(200)).body.data
      .unreadCount,
  ).toBe(1);
});

it("checks stored preferences and role eligibility before staging and before delivery", async () => {
  const missing = await account();
  const recruiter = await account("recruiter", settings);
  const optedIn = await account("candidate", settings);
  await Promise.all([
    stage(missing.id, "missing"),
    stage(recruiter.id, "ineligible"),
    stage(optedIn.id, "opted-in"),
  ]);
  expect(
    await prisma.notificationOutbox.count({
      where: { userId: { in: [missing.id, recruiter.id] } },
    }),
  ).toBe(0);
  expect(
    await prisma.accountNotificationPreferences.findUnique({
      where: { userId: missing.id },
    }),
  ).toBeNull();
  await prisma.accountNotificationPreferences.update({
    where: { userId: optedIn.id },
    data: { evaluationCompleted: false },
  });
  await deliverNotifications(prisma, new Date(Date.now() + 100));
  expect(await records(optedIn.id)).toEqual([]);
  await prisma.accountNotificationPreferences.update({
    where: { userId: optedIn.id },
    data: { evaluationCompleted: true },
  });
  await deliverNotifications(prisma, new Date(Date.now() + 100));
  expect(await records(optedIn.id)).toEqual([]);
});

it("protects the committed action and retries a failed delivery without duplicating messages", async () => {
  const owner = await account("candidate", settings);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: owner.id },
        data: { name: "Business action" },
      });
      await stageNotification(tx, "evaluationCompleted", "recoverable", {
        userId: owner.id,
      });
    });
    const temporaryFailure = prisma.$extends({
      query: {
        notification: {
          createMany({ args, query }) {
            const row = Array.isArray(args.data) ? args.data[0] : args.data;
            if (row.userId === owner.id)
              return query({
                ...args,
                data: { ...row, title: "x".repeat(101) },
              });
            return query(args);
          },
        },
      },
    });
    const now = new Date(Date.now() + 100);
    await deliverNotifications(
      temporaryFailure as unknown as typeof prisma,
      now,
    );
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).name,
    ).toBe("Business action");
    expect(await records(owner.id)).toEqual([]);
    expect(
      await prisma.notificationOutbox.findFirst({
        where: { userId: owner.id },
      }),
    ).toMatchObject({
      attempts: 1,
      processedAt: null,
      availableAt: new Date(now.getTime() + 15000),
    });
    await deliverNotifications(prisma, now);
    expect(await records(owner.id)).toEqual([]);
    const afterDelay = new Date(now.getTime() + 16000);
    await deliverNotifications(prisma, afterDelay);
    await deliverNotifications(prisma, afterDelay);
    expect(await records(owner.id)).toHaveLength(1);
    expect(log.mock.calls).toEqual([
      ["Notification delivery failed. The event will retry."],
    ]);
  } finally {
    log.mockRestore();
  }
});

it("commits source writes during an outbox failure and recovers opted-in recipients once", async () => {
  const owner = await account("candidate", settings);
  const optedOut = await account("candidate");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    // A PostgreSQL statement failure aborts the transaction unless staging rolls back to its savepoint.
    await prisma.$executeRaw`
      ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "test_recovery_event"
      CHECK ("eventKey" <> 'evaluationCompleted:recovery-fixture') NOT VALID
    `;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: owner.id },
          data: { name: "Committed while outbox unavailable" },
        });
        for (const userId of [owner.id, optedOut.id])
          await stageNotification(
            tx,
            "evaluationCompleted",
            "recovery-fixture",
            { userId },
          );
      });
      expect(
        await prisma.user.findUniqueOrThrow({ where: { id: owner.id } }),
      ).toMatchObject({
        name: "Committed while outbox unavailable",
      });
      expect(
        await prisma.notificationRecovery.findMany({
          where: { eventKey: "evaluationCompleted:recovery-fixture" },
          select: { userId: true },
        }),
      ).toEqual([{ userId: owner.id }]);
      await deliverNotifications(prisma);
      expect(
        await prisma.notificationRecovery.count({
          where: { userId: owner.id },
        }),
      ).toBe(1);
      expect(await records(owner.id)).toHaveLength(0);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "NotificationOutbox" DROP CONSTRAINT "test_recovery_event"`;
    }
    await Promise.all([
      deliverNotifications(prisma),
      deliverNotifications(prisma),
    ]);
    expect(
      await prisma.notificationRecovery.count({ where: { userId: owner.id } }),
    ).toBe(0);
    expect(await records(owner.id)).toHaveLength(1);
    expect(await records(optedOut.id)).toHaveLength(0);
    expect(log.mock.calls).toEqual([
      ["Notification event saved for recovery."],
      ["Notification event recovery unavailable."],
    ]);
  } finally {
    log.mockRestore();
  }
});

it("hides and prunes expired notifications and recipient event records", async () => {
  const owner = await account("candidate", settings);
  await stage(owner.id, "expired");
  await deliverNotifications(prisma, new Date(Date.now() + 100));
  const expired = new Date(Date.now() - 91 * 86400000);
  await prisma.notification.updateMany({
    where: { userId: owner.id },
    data: { createdAt: expired },
  });
  await prisma.notificationOutbox.updateMany({
    where: { userId: owner.id },
    data: { createdAt: expired },
  });
  expect((await call(owner.token, "get").expect(200)).body.data.items).toEqual(
    [],
  );
  expect(
    (await call(owner.token, "get", "/unread-count").expect(200)).body.data
      .unreadCount,
  ).toBe(0);
  await pruneNotifications(prisma);
  expect(await records(owner.id)).toEqual([]);
  expect(
    await prisma.notificationOutbox.count({ where: { userId: owner.id } }),
  ).toBe(0);
});

it("delivers support activity by role without storing private content or duplicate ticket updates", async () => {
  const owner = await account("recruiter", settings);
  const admin = await account("admin", settings);
  const other = await account("candidate", settings);
  const privateText = "<script>private text</script>";
  const input = {
    subject: prefix,
    name: "Fixture",
    email: "fixture@example.test",
    category: "Technical issues",
    message: privateText,
    submissionKey: randomUUID(),
  };
  const submit = () =>
    api
      .post("/support")
      .set("Authorization", "Bearer " + owner.token)
      .send(input)
      .expect(201);
  const [first, second] = await Promise.all([submit(), submit()]);
  const reference = first.body.data.reference;
  expect(second.body.data.reference).toBe(reference);
  const reply = (path: string, token: string) =>
    api
      .post(path + "/" + reference + "/replies")
      .set("Authorization", "Bearer " + token)
      .send({ message: privateText })
      .expect(200);
  await reply("/support", owner.token);
  await reply("/admin/support", admin.token);
  const update = () =>
    api
      .patch("/admin/support/" + reference)
      .set("Authorization", "Bearer " + admin.token)
      .send({ status: "Resolved" })
      .expect(200);
  await update();
  await update();
  await deliverNotifications(prisma, new Date(Date.now() + 100));
  const staffNotifications = (await records(admin.id)).filter(
    ({ destination }) => destination.endsWith(reference),
  );
  expect(staffNotifications.map(({ title }) => title).sort()).toEqual([
    "New reply on a support ticket",
    "New support ticket",
  ]);
  const ownerNotifications = await records(owner.id);
  expect(ownerNotifications.map(({ title }) => title).sort()).toEqual([
    "New reply from support",
    "Support ticket status changed",
  ]);
  expect(
    ownerNotifications.every(
      ({ destination }) =>
        destination === "/contact/tickets?ticket=" + reference,
    ),
  ).toBe(true);
  expect(
    JSON.stringify([...staffNotifications, ...ownerNotifications]),
  ).not.toContain(privateText);
  expect(await records(other.id)).toEqual([]);
});

it("drains recovery across full batches and competing consumers with aggregate telemetry", async () => {
  const owner = await account("candidate", settings);
  const createdAt = new Date(Date.now() - 5000);
  await prisma.notificationRecovery.createMany({
    data: Array.from({ length: 127 }, (_, i) => ({
      userId: owner.id,
      kind: "evaluationCompleted",
      eventKey: "evaluationCompleted:burst" + i,
      createdAt,
    })),
  });
  const { notificationBacklog } = await import("../src/services/notifications");
  const { drainNotifications } = await import("../../worker/src/notifications");
  const before = await notificationBacklog(prisma);
  expect(before.recovery).toBeGreaterThanOrEqual(127);
  expect(before.oldestPendingMs).toBeGreaterThanOrEqual(5000);
  const first = await drainNotifications(prisma);
  expect(first.batches).toBeGreaterThanOrEqual(3);
  expect(first.recovered).toBeGreaterThanOrEqual(127);
  expect(await records(owner.id)).toHaveLength(127);
  await prisma.notificationRecovery.createMany({
    data: Array.from({ length: 101 }, (_, i) => ({
      userId: owner.id,
      kind: "evaluationCompleted",
      eventKey: "evaluationCompleted:second" + i,
      createdAt,
    })),
  });
  await Promise.all([drainNotifications(prisma), drainNotifications(prisma)]);
  expect(await records(owner.id)).toHaveLength(228);
  expect(
    await prisma.notificationRecovery.count({ where: { userId: owner.id } }),
  ).toBe(0);
});
