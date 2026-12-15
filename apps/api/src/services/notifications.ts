import {
  IdSchema,
  NOTIFICATION_EVENTS_BY_ROLE,
  NotificationDestinationSchema,
  notificationRetentionDays,
  type NotificationCategory,
  type NotificationEvent,
  type UserRole,
} from "@devrank/contracts";
import {
  Prisma,
  type NotificationOutbox,
  type PrismaClient,
} from "../generated/prisma/client";

type Template = {
  roles: readonly UserRole[];
  preference?: NotificationEvent;
  category: NotificationCategory;
  title: string;
  message: string;
  destination: string;
};

const templates = {
  evaluationCompleted: {
    roles: ["candidate"],
    preference: "evaluationCompleted",
    category: "evaluation",
    title: "Evaluation completed",
    message: "Your evaluation results are ready to review.",
    destination: "/candidate/dashboard",
  },
  evaluationFailed: {
    roles: ["candidate"],
    preference: "evaluationFailed",
    category: "evaluation",
    title: "Evaluation could not finish",
    message: "Check your evaluation status for next steps.",
    destination: "/candidate/dashboard",
  },
  platformVerified: {
    roles: ["candidate"],
    preference: "platformVerificationUpdates",
    category: "verification",
    title: "Platform verified",
    message: "DevRank confirmed ownership of a linked platform account.",
    destination: "/settings/connected-accounts",
  },
  platformVerificationRemoved: {
    roles: ["candidate"],
    preference: "platformVerificationUpdates",
    category: "verification",
    title: "Platform verification removed",
    message:
      "A previously verified platform account was changed or disconnected.",
    destination: "/settings/connected-accounts",
  },
  applicationSubmitted: {
    roles: ["admin"],
    category: "application",
    title: "New recruiter application",
    message: "A recruiter application is ready for review.",
    destination: "/workspace/applications/",
  },
  applicationApproved: {
    roles: ["candidate", "recruiter"],
    preference: "recruiterApplicationUpdates",
    category: "application",
    title: "Recruiter application approved",
    message: "Review your application for the next steps.",
    destination: "/become-a-recruiter",
  },
  applicationRejected: {
    roles: ["candidate", "recruiter"],
    preference: "recruiterApplicationUpdates",
    category: "application",
    title: "Recruiter application decision",
    message:
      "Your recruiter application was declined. Review the decision for details.",
    destination: "/become-a-recruiter",
  },
  invitationAvailable: {
    roles: ["candidate", "recruiter"],
    preference: "recruiterApplicationUpdates",
    category: "application",
    title: "Recruiter invitation available",
    message:
      "An administrator issued an invitation for your approved application.",
    destination: "/become-a-recruiter",
  },
  pipelineUpdated: {
    roles: ["recruiter"],
    preference: "recruitmentActivity",
    category: "recruitment",
    title: "Hiring pipeline updated",
    message: "An entry moved into a new stage in your hiring pipeline.",
    destination: "/recruiter/dashboard?tab=pipeline&job=",
  },
  ticketOpened: {
    roles: ["admin"],
    category: "support",
    title: "New support ticket",
    message: "A support request is waiting for review.",
    destination: "/workspace/support?ticket=",
  },
  ticketStaffReply: {
    roles: ["candidate", "recruiter", "admin"],
    preference: "supportTicketReplies",
    category: "support",
    title: "New reply from support",
    message: "DevRank support replied to your ticket.",
    destination: "/contact/tickets?ticket=",
  },
  ticketOwnerReply: {
    roles: ["admin"],
    preference: "supportTicketReplies",
    category: "support",
    title: "New reply on a support ticket",
    message: "A ticket owner replied to an active support request.",
    destination: "/workspace/support?ticket=",
  },
  ticketStatusChanged: {
    roles: ["candidate", "recruiter", "admin"],
    preference: "supportTicketReplies",
    category: "support",
    title: "Support ticket status changed",
    message: "DevRank support updated the status of your ticket.",
    destination: "/contact/tickets?ticket=",
  },
  evaluationNeedsReview: {
    roles: ["admin"],
    category: "operations",
    title: "Evaluation needs attention",
    message:
      "An evaluation ended with a worker error. Check the collection worker logs.",
    destination: "/workspace",
  },
} satisfies Record<string, Template>;

type Kind = keyof typeof templates;
type Audience =
  | { userId: string }
  | { candidateProfileId: string }
  | { admins: true; excludeUserId?: string };

function eligibleRoles(template: Template) {
  const { preference } = template;
  return template.roles.filter(
    (role) =>
      !preference ||
      (
        NOTIFICATION_EVENTS_BY_ROLE[role] as readonly NotificationEvent[]
      ).includes(preference),
  );
}

function destination(template: Template, reference?: string | null) {
  return NotificationDestinationSchema.parse(
    template.destination + (reference ? IdSchema.parse(reference) : ""),
  );
}

/**
 * Stage only opted-in recipients in the source transaction. Isolate staging
 * errors so PostgreSQL can still commit the source action after a local error.
 */
export async function stageNotification(
  tx: Prisma.TransactionClient,
  kind: Kind,
  sourceId: string,
  audience: Audience,
  reference?: string,
) {
  const template: Template = templates[kind];
  const roleFilter = Prisma.join(
    eligibleRoles(template).map((role) => Prisma.sql`${role}::"UserRole"`),
  );
  const recipient =
    "userId" in audience
      ? Prisma.sql`owner.id = ${audience.userId}`
      : "candidateProfileId" in audience
        ? Prisma.sql`owner.id = (SELECT "userId" FROM "CandidateProfile" WHERE id = ${audience.candidateProfileId})`
        : Prisma.sql`owner.role = 'admin' AND owner.id IS DISTINCT FROM ${audience.excludeUserId ?? null}`;
  await tx.$executeRaw`SAVEPOINT stage_notification`;
  try {
    destination(template, reference);
    await tx.$executeRaw`
      INSERT INTO "NotificationOutbox" ("userId", "eventKey", kind, reference)
      SELECT owner.id, ${kind + ":" + sourceId}, ${kind}, ${reference ?? null}
      FROM "User" owner
      WHERE ${recipient} AND owner.role IN (${roleFilter})
        ${
          template.preference
            ? Prisma.sql`AND EXISTS (
            SELECT FROM "AccountNotificationPreferences" pref
            WHERE pref."userId" = owner.id AND pref.${Prisma.raw('"' + template.preference + '"')}
          )`
            : Prisma.empty
        }
      ON CONFLICT ("userId", "eventKey") DO NOTHING
    `;
  } catch {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT stage_notification`;
    console.error("Notification event staging failed.");
  } finally {
    await tx.$executeRaw`RELEASE SAVEPOINT stage_notification`;
  }
}

export function notificationCutoff(now = new Date()) {
  return new Date(now.getTime() - notificationRetentionDays * 86_400_000);
}

export async function deliverNotifications(
  client: PrismaClient,
  now = new Date(),
) {
  return client.$transaction(
    async (tx) => {
      const events = await tx.$queryRaw<NotificationOutbox[]>`
      SELECT * FROM "NotificationOutbox"
      WHERE "processedAt" IS NULL AND "availableAt" <= ${now}
        AND "createdAt" >= ${notificationCutoff(now)}
      ORDER BY "availableAt", id
      LIMIT 50 FOR UPDATE SKIP LOCKED
    `;
      for (const event of events) {
        await tx.$executeRaw`SAVEPOINT deliver_notification`;
        try {
          if (!Object.hasOwn(templates, event.kind))
            throw new Error("Unknown notification event");
          const template: Template = templates[event.kind as Kind];
          const owner = await tx.user.findUnique({
            where: { id: event.userId },
            select: { role: true, notificationPreferences: true },
          });
          if (
            owner &&
            eligibleRoles(template).includes(owner.role) &&
            (!template.preference ||
              owner.notificationPreferences?.[template.preference])
          ) {
            await tx.notification.createMany({
              data: {
                userId: event.userId,
                eventKey: event.eventKey,
                category: template.category,
                title: template.title,
                message: template.message,
                destination: destination(template, event.reference),
                createdAt: event.createdAt,
              },
              skipDuplicates: true,
            });
          }
          await tx.notificationOutbox.update({
            where: { id: event.id },
            data: { processedAt: now },
          });
        } catch {
          await tx.$executeRaw`ROLLBACK TO SAVEPOINT deliver_notification`;
          const delaySeconds = Math.min(
            3600,
            15 * 2 ** Math.min(event.attempts, 8),
          );
          await tx.notificationOutbox.update({
            where: { id: event.id },
            data: {
              attempts: { increment: 1 },
              availableAt: new Date(now.getTime() + delaySeconds * 1000),
            },
          });
          console.error("Notification delivery failed. The event will retry.");
        } finally {
          await tx.$executeRaw`RELEASE SAVEPOINT deliver_notification`;
        }
      }
      return events.length;
    },
    { timeout: 15_000 },
  );
}

export async function pruneNotifications(
  client: PrismaClient,
  now = new Date(),
) {
  const cutoff = notificationCutoff(now);
  for (const table of [
    Prisma.sql`"Notification"`,
    Prisma.sql`"NotificationOutbox"`,
  ]) {
    await client.$executeRaw`
      DELETE FROM ${table} WHERE id IN (
        SELECT id FROM ${table} WHERE "createdAt" < ${cutoff}
        ORDER BY "createdAt" LIMIT 500 FOR UPDATE SKIP LOCKED
      )
    `;
  }
}
