import { createHash } from "node:crypto";
import { createClerkClient } from "@clerk/backend";
import { pool, prisma } from "../db";
import type { PrismaClient } from "../generated/prisma/client";
import { lockCandidateProfile } from "../services/candidateProfiles";
import { deletionKey } from "../services/accountDeletion";

type Identity = {
  id: string;
  banned: boolean;
  locked: boolean;
  primaryEmailAddressId: string | null;
  emailAddresses: {
    id: string;
    emailAddress: string;
    verification: { status: string } | null;
  }[];
};
class Refusal extends Error {}
const auditId = "installation.first_admin";

// CLI only. The operator supplies an independently approved subject and local ID.
export async function firstAdmin(
  client: PrismaClient,
  lookup: (subject: string) => Promise<Identity>,
  input: {
    subject: string;
    userId: string;
    apply: boolean;
    confirmation?: string;
  },
) {
  const { subject, userId, apply, confirmation } = input;
  if (!/^user_[a-zA-Z0-9_-]{1,128}$/.test(subject) || !userId)
    throw new Refusal("Specify FIRST_ADMIN_SUBJECT and FIRST_ADMIN_USER_ID.");
  const identity = await lookup(subject);
  const email = identity.emailAddresses
    .find(
      (address) =>
        address.id === identity.primaryEmailAddressId &&
        address.verification?.status === "verified",
    )
    ?.emailAddress.toLowerCase();
  if (!email || identity.id !== subject || identity.banned || identity.locked)
    throw new Refusal(
      "Active Clerk identity with verified primary address required.",
    );
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([subject, userId, email]))
    .digest("hex")
    .slice(0, 24);
  if (apply && confirmation !== fingerprint)
    throw new Refusal("FIRST_ADMIN_CONFIRM must match the dry run.");
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('devrank.first-admin',1))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${subject},0))`;
    if (
      (await tx.auditLog.findUnique({ where: { id: auditId } })) ||
      (await tx.user.findFirst({
        where: { role: "admin" },
        select: { id: true },
      }))
    )
      throw new Refusal("First administrator provisioning is closed.");
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
    await lockCandidateProfile(tx, userId);
    const target = await tx.user.findFirst({
      where: {
        id: userId,
        clerkUserId: subject,
        email,
        role: "candidate",
        OR: [
          { candidateProfile: null },
          {
            candidateProfile: {
              onboardingStep: "role",
              targetRole: null,
              publicProfileConsentAt: null,
              consents: { none: {} },
              collectionRuns: { none: {} },
              resume: null,
              scorecardShare: null,
            },
          },
        ],
        recruiterProfile: null,
        recruiterApplications: { none: {} },
      },
      select: { id: true },
    });
    if (
      !target ||
      (await tx.clerkSyncState.findFirst({
        where: {
          subject: { in: [subject, deletionKey(subject)] },
          deleted: true,
        },
      }))
    )
      throw new Refusal(
        "Expected a matching, synchronized account before onboarding.",
      );
    if (apply) {
      await tx.user.update({ where: { id: userId }, data: { role: "admin" } });
      await tx.auditLog.create({
        data: {
          id: auditId,
          action: "admin.bootstrap",
          entityType: "User",
          entityId: userId,
        },
      });
    }
    return { fingerprint, applied: apply };
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["--dry-run", "--apply"].includes(args[0]))
    throw new Refusal("Use --dry-run or --apply.");
  const required = [
    "DATABASE_URL",
    "CLERK_SECRET_KEY",
    "FIRST_ADMIN_SUBJECT",
    "FIRST_ADMIN_USER_ID",
  ];
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length)
    throw new Refusal("Missing settings: " + missing.join(", "));
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const result = await firstAdmin(prisma, (id) => clerk.users.getUser(id), {
    subject: process.env.FIRST_ADMIN_SUBJECT!,
    userId: process.env.FIRST_ADMIN_USER_ID!,
    apply: args[0] === "--apply",
    confirmation: process.env.FIRST_ADMIN_CONFIRM,
  });
  console.log(
    result.applied
      ? "First administrator created."
      : "Dry run. Eligible verified account. Target fingerprint",
    result.fingerprint,
  );
}
if (require.main === module)
  void main()
    .catch((error) => {
      console.error(
        error instanceof Refusal
          ? error.message
          : "Provisioning failed. Verify configuration, Clerk and database access.",
      );
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
      await pool.end();
    });
