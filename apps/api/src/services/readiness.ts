import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { DeveloperRoleSchema, deploymentIssues } from "@devrank/contracts";
import { prisma } from "../db";
import { readWorkerFleet } from "../collection/workerCapabilities";
import { notificationBacklog } from "./notifications";
import type { PrismaClient } from "../generated/prisma/client";

async function migrationManifest() {
  const directory = join(__dirname, "../../prisma/migrations");
  const names = (await readdir(directory)).filter((name) => /^\d+_/.test(name));
  if (!names.length) throw Error("Missing migrations");
  return Promise.all(
    names.map(async (name) => ({
      name,
      checksum: createHash("sha256")
        .update(await readFile(join(directory, name, "migration.sql")))
        .digest("hex"),
    })),
  );
}
let manifest: Awaited<ReturnType<typeof migrationManifest>> | undefined;
export async function migrationsCurrent(client: PrismaClient) {
  manifest ??= await migrationManifest();
  const applied = await client.$queryRaw<
    { migration_name: string; checksum: string; finished_at: Date | null }[]
  >`
 SELECT migration_name,checksum,finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`;
  return (
    applied.length === manifest.length &&
    manifest.every(({ name, checksum }) =>
      applied.some(
        (row) =>
          row.migration_name === name &&
          row.finished_at &&
          row.checksum === checksum,
      ),
    )
  );
}

export async function readinessReport(
  client = prisma,
  env: NodeJS.ProcessEnv = process.env,
) {
  const configuration =
    env.NODE_ENV === "production" ? deploymentIssues("api", env) : [];
  const [postgres, fleet] = await Promise.all([
    client.$queryRaw`SELECT 1`.then(
      () => true,
      () => false,
    ),
    readWorkerFleet(env.REDIS_URL).catch(() => null),
  ]);
  const migrations =
    postgres && (await migrationsCurrent(client).catch(() => false));
  const [rules, notifications] = migrations
    ? await Promise.all([
        client.roleScoringRule
          .findMany({ where: { isActive: true }, select: { role: true } })
          .catch(() => []),
        notificationBacklog(client).catch(() => null),
      ])
    : ([[], null] as const);
  const missingRules = DeveloperRoleSchema.options.filter(
    (role) => !rules.some((rule) => rule.role === role),
  );
  const degraded = [];
  if (!fleet?.authorized) degraded.push("leetcode_manual");
  if (
    notifications &&
    (notifications.oldestPendingMs >= 60000 ||
      notifications.recovery ||
      notifications.retrying)
  )
    degraded.push("notification_backlog");
  return {
    ready:
      !configuration.length &&
      postgres &&
      migrations &&
      !missingRules.length &&
      !!fleet?.online &&
      !!notifications,
    configuration,
    postgres,
    migrations,
    missingRules,
    redis: !!fleet,
    worker: !!fleet?.online,
    notifications,
    degraded,
  };
}

// Share an outstanding probe. Slow stores must not create a queue of probes.
let probing: Promise<boolean> | undefined;
export async function ready() {
  probing ??= readinessReport()
    .then(
      (result) => result.ready,
      () => false,
    )
    .finally(() => {
      probing = undefined;
    });
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      probing,
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 3000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
