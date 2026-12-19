import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { deploymentIssues, requireDeployment } from "@devrank/contracts";
import { pool } from "../src/db";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedScoringRules, seedDatabase } from "../prisma/seed";
import { firstAdmin } from "../src/ops/firstAdmin";
import { eraseAccount } from "../src/services/accountDeletion";
import { readinessReport } from "../src/services/readiness";

const schema = "release_" + randomUUID().replaceAll("-", "");
const local = new Pool({
  ...pool.options,
  options: "-c search_path=" + schema,
});
const client = new PrismaClient({ adapter: new PrismaPg(local, { schema }) });
const migrations = new URL("../prisma/migrations/", import.meta.url);
beforeAll(async () => {
  await pool.query('CREATE SCHEMA "' + schema + '"');
  expect(
    (await local.query("select current_schema() as name")).rows[0].name,
  ).toBe(schema);
  for (const name of (await readdir(migrations))
    .filter((n) => /^\d/.test(n))
    .sort())
    await local.query(
      await readFile(new URL(name + "/migration.sql", migrations), "utf8"),
    );
  await local.query(
    'CREATE TABLE "_prisma_migrations" AS SELECT * FROM public."_prisma_migrations"',
  );
});
afterAll(async () => {
  await client.$disconnect();
  await local.end();
  await pool.query('DROP SCHEMA "' + schema + '" CASCADE');
  await pool.end();
});
it("identifies missing or invalid service settings without values and preserves development", () => {
  expect(deploymentIssues("worker", {})).toEqual(["DATABASE_URL", "REDIS_URL"]);
  expect(deploymentIssues("web", {})).toEqual([
    "API_URL",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "CLERK_SECRET_KEY",
    "CLERK_AUTHORIZED_PARTIES",
  ]);
  expect(
    deploymentIssues("api", {
      CLERK_AUTHORIZED_PARTIES: "http://example.test",
    }),
  ).toContain("CLERK_AUTHORIZED_PARTIES");
  expect(() =>
    requireDeployment("web", {
      NODE_ENV: "production",
      CLERK_SECRET_KEY: "private",
    }),
  ).toThrow(
    /^Missing or invalid web settings: API_URL, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_AUTHORIZED_PARTIES$/,
  );
  expect(() =>
    requireDeployment("web", { NODE_ENV: "development" }),
  ).not.toThrow();
});
it("deploys rules only, refuses demo seed and detects inactive rules, Redis failure and pending migrations", async () => {
  vi.stubEnv("NODE_ENV", "production");
  try {
    await expect(seedDatabase(client)).rejects.toThrow("rules-only");
  } finally {
    vi.unstubAllEnvs();
  }
  await seedScoringRules(client);
  expect(await client.user.count()).toBe(0);
  expect(
    await client.roleScoringRule.count({ where: { isActive: true } }),
  ).toBe(4);
  await client.user.create({
    data: {
      clerkUserId: "user_health",
      notificationRecovery: {
        create: {
          kind: "evaluationCompleted",
          eventKey: "recovery",
          createdAt: new Date(Date.now() - 120000),
        },
      },
    },
  });
  const probe = () =>
    readinessReport(client, {
      NODE_ENV: "test",
      REDIS_URL: "redis://127.0.0.1:1",
    });
  const report = await probe();
  expect(report.degraded).toContain("notification_backlog");
  expect(report.notifications?.recovery).toBe(1);
  expect(report.notifications?.oldestPendingMs).toBeGreaterThanOrEqual(120000);
  expect(report).toMatchObject({
    postgres: true,
    migrations: true,
    redis: false,
    worker: false,
    ready: false,
    missingRules: [],
  });
  await client.roleScoringRule.update({
    where: { role: "sde" },
    data: { isActive: false },
  });
  expect((await probe()).missingRules).toEqual(["sde"]);
  await local.query(
    'DELETE FROM "_prisma_migrations" WHERE migration_name=(SELECT max(migration_name) FROM "_prisma_migrations")',
  );
  expect((await probe()).migrations).toBe(false);
});
const identity = async (id: string) => ({
  id,
  banned: false,
  locked: false,
  primaryEmailAddressId: "main",
  emailAddresses: [
    {
      id: "main",
      emailAddress: id + "@example.test",
      verification: { status: "verified" },
    },
  ],
});
async function candidate() {
  const subject = "user_" + randomUUID();
  const user = await client.user.create({
    data: {
      clerkUserId: subject,
      email: subject + "@example.test",
      candidateProfile: { create: {} },
    },
  });
  return { subject, userId: user.id, apply: false };
}
it("rejects unverified subjects, wrong bindings and unauthorized application without writes", async () => {
  const input = await candidate();
  await expect(
    firstAdmin(client, identity, { ...input, subject: "guest@example.test" }),
  ).rejects.toThrow("SUBJECT");
  await expect(
    firstAdmin(
      client,
      async (id) => ({ ...(await identity(id)), primaryEmailAddressId: null }),
      input,
    ),
  ).rejects.toThrow("verified");
  await expect(
    firstAdmin(
      client,
      async (id) => ({ ...(await identity(id)), id: "user_wrong" }),
      input,
    ),
  ).rejects.toThrow("verified");
  await expect(
    firstAdmin(client, identity, { ...input, userId: "other" }),
  ).rejects.toThrow("matching");
  await expect(
    firstAdmin(client, identity, {
      ...input,
      apply: true,
      confirmation: "wrong",
    }),
  ).rejects.toThrow("CONFIRM");
  await client.candidateProfile.update({
    where: { userId: input.userId },
    data: { targetRole: "sde" },
  });
  await expect(firstAdmin(client, identity, input)).rejects.toThrow("matching");
  expect(await client.user.count({ where: { role: "admin" } })).toBe(0);
  expect(await client.auditLog.count()).toBe(0);
});
it("serializes two approved targets, audits one and stays closed after erasure", async () => {
  const inputs = await Promise.all([candidate(), candidate()]);
  const approvals = await Promise.all(
    inputs.map(async (input) => ({
      ...input,
      apply: true,
      confirmation: (await firstAdmin(client, identity, input)).fingerprint,
    })),
  );
  expect(await client.auditLog.count()).toBe(0);
  const attempts = await Promise.allSettled(
    approvals.map((input) => firstAdmin(client, identity, input)),
  );
  expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const admins = await client.user.findMany({ where: { role: "admin" } });
  expect(admins).toHaveLength(1);
  expect(await client.auditLog.findMany()).toMatchObject([
    { entityId: admins[0].id, action: "admin.bootstrap", metadata: null },
  ]);
  await expect(firstAdmin(client, identity, approvals[0])).rejects.toThrow(
    "closed",
  );
  await client.$transaction((tx) => eraseAccount(tx, admins[0].clerkUserId));
  expect(await client.user.count({ where: { role: "admin" } })).toBe(0);
  await expect(firstAdmin(client, identity, approvals[1])).rejects.toThrow(
    "closed",
  );
  expect(
    (
      await client.auditLog.findFirstOrThrow({
        where: { action: "admin.bootstrap" },
      })
    ).entityId,
  ).toBe("removed");
});
