import {
  CandidateDashboardSchema,
  PlatformSchema,
  ReportPlatformMetricsSchema,
  type CandidateDashboardData,
} from "@devrank/contracts";
import { prisma } from "../db";
import { getProfessionalProfileSummary } from "./professionalProfiles";

const activityLimit = 12;
type Activity = CandidateDashboardData["activity"][number];
const accountActions = {
  "candidate.professional_profile_published": "profile_published",
  "candidate.platform_deleted": "platform_disconnected",
  "candidate.platform_verified": "platform_verified",
} as const;
const notificationKinds = {
  platformVerified: "platform_verified",
  platformVerificationRemoved: "verification_removed",
  ticketStaffReply: "support_reply",
  ticketStatusChanged: "support_status",
} as const;

export async function getCandidateDashboard(userId: string) {
  const { id, ...profile } = await getProfessionalProfileSummary(userId);
  const [runs, changes, notices, observations] = await Promise.all([
    prisma.collectionRun.findMany({
      where: {
        candidateProfile: { userId },
        OR: [{ startedAt: { not: null } }, { completedAt: { not: null } }],
      },
      select: { id: true, startedAt: true, completedAt: true, status: true },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: activityLimit,
    }),
    prisma.auditLog.findMany({
      where: {
        actorUserId: userId,
        OR: [
          {
            entityType: "CandidateProfile",
            entityId: id,
            action: "candidate.professional_profile_published",
          },
          {
            entityType: "PlatformAccount",
            action: {
              in: ["candidate.platform_deleted", "candidate.platform_verified"],
            },
          },
        ],
      },
      select: { id: true, action: true, createdAt: true, metadata: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: activityLimit,
    }),
    prisma.notification.findMany({
      where: {
        userId,
        OR: Object.keys(notificationKinds).map((kind) => ({
          eventKey: { startsWith: kind + ":" },
        })),
      },
      select: { id: true, eventKey: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: activityLimit,
    }),
    // At most one persisted observation per current handle. Cached collector
    // observations retain the original fetch time. Account creation bounds the scope.
    prisma.$queryRaw<
      { platform: string; handle: string; fetchedAt: Date; metrics: unknown }[]
    >`
      SELECT account.platform::text, account.handle, observation."fetchedAt",
             jsonb_strip_nulls(jsonb_build_object(
               'problemsSolved', observation.metrics->'problemsSolved',
               'problemsSolvedIsLowerBound', observation.metrics->'problemsSolvedIsLowerBound',
               'contestsParticipated', observation.metrics->'contestsParticipated',
               'contestRating', observation.metrics->'contestRating',
               'publicRepositoryCount', observation.metrics->'publicRepositoryCount',
               'eligibleRepositoryCount', CASE WHEN account.platform='gitlab' THEN observation.metrics->'eligibleRepositoryCount' END,
               'commitCount', observation.metrics->'commitCount',
               'commitCountIsLowerBound', observation.metrics->'commitCountIsLowerBound'
             )) AS metrics
      FROM "PlatformAccount" account
      JOIN "CandidateProfile" profile ON profile.id = account."candidateProfileId"
      JOIN LATERAL (
        SELECT snapshot."fetchedAt", snapshot."normalizedMetrics" AS metrics
        FROM "PlatformSnapshot" snapshot
        JOIN "CollectionRun" run ON run.id = snapshot."collectionRunId"
          AND run."candidateProfileId" = profile.id
        WHERE snapshot."candidateProfileId" = profile.id
          AND snapshot.platform = account.platform
          AND snapshot."collectionMethod" = 'auto_fetched'
          AND snapshot."fetchedAt" >= account."createdAt"
          AND lower(snapshot."normalizedMetrics"->>'handle') = lower(account.handle)
          -- A GitLab username can survive revocation or move to a new owner.
          -- Keep exploratory observations separate from proof-bound counts.
          AND (account.platform <> 'gitlab' OR CASE WHEN account."isVerified"
            THEN snapshot."normalizedMetrics"->>'ownershipProofId' = account."proofId"
            ELSE snapshot."normalizedMetrics"->>'ownershipProofId' IS NULL
              AND (account."ownershipEndedAt" IS NULL OR snapshot."fetchedAt" >= account."ownershipEndedAt")
          END)
          AND (
            jsonb_typeof(snapshot."normalizedMetrics"->'publicRepositoryCount') = 'number'
            OR (account.platform='gitlab' AND jsonb_typeof(snapshot."normalizedMetrics"->'eligibleRepositoryCount') = 'number')
            OR jsonb_typeof(snapshot."normalizedMetrics"->'commitCount') = 'number'
            OR jsonb_typeof(snapshot."normalizedMetrics"->'problemsSolved') = 'number'
            OR jsonb_typeof(snapshot."normalizedMetrics"->'contestRating') = 'number'
            OR jsonb_typeof(snapshot."normalizedMetrics"->'contestsParticipated') = 'number'
          )
        ORDER BY snapshot."fetchedAt" DESC, snapshot.id DESC
        LIMIT 1
      ) observation ON true
      WHERE profile."userId" = ${userId}
    `,
  ]);

  const activity: Activity[] = [];
  for (const run of runs) {
    if (run.startedAt)
      activity.push({
        id: run.id + "-started",
        kind: "evaluation_started",
        at: run.startedAt.toISOString(),
      });
    if (run.completedAt && (run.status === "done" || run.status === "failed")) {
      activity.push({
        id: run.id + "-finished",
        kind:
          run.status === "done" ? "evaluation_completed" : "evaluation_failed",
        at: run.completedAt.toISOString(),
      });
    }
  }
  for (const change of changes) {
    const kind = accountActions[change.action as keyof typeof accountActions];
    const metadata = change.metadata;
    const platform = PlatformSchema.safeParse(
      metadata && typeof metadata === "object" && "platform" in metadata
        ? metadata.platform
        : null,
    ).data;
    if (kind)
      activity.push({
        id: change.id,
        kind,
        at: change.createdAt.toISOString(),
        platform,
      });
  }
  const recordedChanges = new Set(changes.map(({ id }) => id));
  for (const notice of notices) {
    const [type, source] = notice.eventKey.split(":");
    if (recordedChanges.has(source)) continue;
    const kind = notificationKinds[type as keyof typeof notificationKinds];
    if (kind)
      activity.push({
        id: notice.id,
        kind,
        at: notice.createdAt.toISOString(),
      });
  }

  return CandidateDashboardSchema.parse({
    profile,
    activity: activity
      .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
      .slice(0, activityLimit),
    observations: observations.flatMap(
      ({ platform, handle, fetchedAt, metrics }) => {
        const parsed = ReportPlatformMetricsSchema.safeParse(metrics).data;
        const source = PlatformSchema.safeParse(platform).data;
        return source &&
          parsed &&
          Object.entries(parsed).some(
            ([key, value]) =>
              !key.endsWith("LowerBound") && typeof value === "number",
          )
          ? [
              {
                platform: source,
                handle,
                fetchedAt: fetchedAt.toISOString(),
                metrics: parsed,
              },
            ]
          : [];
      },
    ),
  });
}
