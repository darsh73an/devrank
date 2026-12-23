import Link from "next/link";
import {
  PLATFORM_METADATA,
  platformCapabilities,
  platformOwnershipLabels,
  platformOwnershipStatus,
  type CandidateDashboardData,
  type PlatformAccount,
} from "@devrank/contracts";
import { Alert, Badge, Card, CardContent } from "../../../../components/ui";
import { Icon, type IconName } from "../../../../components/ui/Icon";
import { platformSettings, recommendNextSteps } from "./recommendations";
import { linkStyle, muted, reportDate, scoreText } from "./score-format";

export function Recommendations({
  items,
  partial,
  profilePercentage,
}: {
  items: ReturnType<typeof recommendNextSteps>;
  partial: boolean;
  profilePercentage?: number;
}) {
  function renderItem({ title, reason, href, action }: (typeof items)[number]) {
    return (
      <li
        key={title}
        className="min-w-0 space-y-1 py-2.5 text-sm first:pt-0 last:pb-0"
      >
        <h3 className="font-medium">{title}</h3>
        <p className={muted}>{reason}</p>
        <Link
          href={href}
          className={`inline-flex min-h-8 items-center ${linkStyle}`}
        >
          {action}
          <span className="sr-only"> for {title}</span>
        </Link>
      </li>
    );
  }
  return (
    <Card as="section">
      <CardContent className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon name="arrow" className="text-accent" />
          Recommended next steps
        </h2>
        {items.length ? (
          <>
            <ol className="divide-y divide-line">
              {items.slice(0, 2).map(renderItem)}
            </ol>
            {items.length > 2 && (
              <details className="border-t border-line pt-2 text-sm">
                <summary className="cursor-pointer font-medium">
                  More next steps ({items.length - 2})
                </summary>
                <ol start={3} className="mt-2 divide-y divide-line">
                  {items.slice(2).map(renderItem)}
                </ol>
              </details>
            )}
          </>
        ) : (
          <p className={`text-sm ${muted}`}>
            {partial
              ? "Recommendations are temporarily unavailable."
              : "You’re up to date on the available profile and assessment actions."}
          </p>
        )}
        {profilePercentage !== undefined && (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-line pt-2 text-sm">
            <Link
              href="/candidate/profile#profile-completeness"
              className={linkStyle}
            >
              Profile {profilePercentage}% complete
            </Link>
            <meter
              id="profile-completeness"
              aria-label="Profile completeness"
              className="score-meter h-2 w-20"
              value={profilePercentage}
              max={100}
            />
          </div>
        )}
        {partial && items.length > 0 && (
          <p className={`text-xs ${muted}`}>
            Some account data is temporarily unavailable.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

const platformIcons: Record<PlatformAccount["platform"], IconName> = {
  github: "git",
  gitlab: "git",
  hackerrank: "code",
  leetcode: "code",
  codeforces: "chart",
  codewars: "shield",
  atcoder: "monitor",
  gfg: "file",
  codechef: "pipeline",
};

function platformStats(
  metrics:
    CandidateDashboardData["observations"][number]["metrics"] | undefined,
) {
  if (!metrics) return "";
  return [
    metrics.publicRepositoryCount != null &&
      `${scoreText(metrics.publicRepositoryCount)} public repos`,
    metrics.eligibleRepositoryCount != null &&
      `${scoreText(metrics.eligibleRepositoryCount)} eligible projects observed`,
    metrics.commitCount != null &&
      `${metrics.commitCountIsLowerBound ? "≥ " : ""}${scoreText(metrics.commitCount)} observed commits`,
    metrics.problemsSolved != null &&
      `${metrics.problemsSolvedIsLowerBound ? "≥ " : ""}${scoreText(metrics.problemsSolved)} solved`,
    metrics.contestRating != null &&
      `${scoreText(metrics.contestRating)} rating`,
    metrics.contestsParticipated != null &&
      `${scoreText(metrics.contestsParticipated)} contests`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ConnectedPlatforms({
  accounts,
  observations,
  unavailable,
}: {
  accounts?: PlatformAccount[];
  observations?: CandidateDashboardData["observations"];
  unavailable?: PlatformAccount["platform"][];
}) {
  return (
    <Card as="section">
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Connected platforms</h2>
          <Link href={platformSettings} className={`text-sm ${linkStyle}`}>
            Manage connections
          </Link>
        </div>
        {accounts?.length ? (
          <ul className="divide-y divide-line">
            {accounts.map((account) => {
              const { platform } = account;
              const meta = PLATFORM_METADATA[platform];
              const observation = observations?.find(
                (item) =>
                  item.platform === platform && item.handle === account.handle,
              );
              const fetched = platformStats(observation?.metrics);
              const manual = platformStats(account?.manualStats ?? undefined);
              const sync = account?.lastSyncedAt ?? observation?.fetchedAt;
              return (
                <li
                  key={platform}
                  className="min-w-0 space-y-1.5 py-3 text-sm first:pt-0 last:pb-0"
                >
                  <h3 className="flex items-center gap-2 font-medium">
                    <Icon
                      name={platformIcons[platform]}
                      className="shrink-0 text-accent"
                    />
                    {meta.displayName}
                  </h3>
                  <p className={`break-all ${muted}`}>{account.handle}</p>
                  <div className="flex flex-wrap gap-1">
                    <Badge
                      variant={
                        unavailable?.includes(platform) ? "warning" : "default"
                      }
                    >
                      {unavailable?.includes(platform)
                        ? "Linked · collection issue"
                        : "Linked"}
                    </Badge>
                    <Badge
                      variant={
                        platformOwnershipStatus(account) === "verified"
                          ? "success"
                          : "default"
                      }
                    >
                      {
                        platformOwnershipLabels[
                          platformOwnershipStatus(account)
                        ]
                      }
                    </Badge>
                  </div>
                  {fetched && <p>Platform-fetched · {fetched}</p>}
                  {manual && <p>Self-reported · {manual}</p>}
                  <p className={`text-xs ${muted}`}>
                    {sync ? (
                      <>
                        Last successful sync ·{" "}
                        <time dateTime={sync}>{reportDate(sync)}</time>
                      </>
                    ) : (
                      "No successful sync recorded"
                    )}
                  </p>
                  {platformOwnershipStatus(account) !== "verified" &&
                    platformCapabilities()[account.platform].ownership !==
                      "unavailable" && (
                      <Link href={platformSettings} className={linkStyle}>
                        Verify {meta.displayName} ownership
                      </Link>
                    )}
                </li>
              );
            })}
          </ul>
        ) : accounts ? (
          <p className={`text-sm ${muted}`}>
            No accounts linked. Connect a developer platform to provide evidence
            for your evaluation.
          </p>
        ) : (
          <Alert variant="warning">
            Platform connections are temporarily unavailable.
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

const activityLabels = {
  evaluation_started: ["Evaluation started", "#evaluation"],
  evaluation_completed: ["Evaluation completed", "#assessment-overview"],
  evaluation_failed: ["Evaluation failed", "#evaluation"],
  profile_published: ["Professional profile published", "/candidate/profile"],
  platform_verified: ["Platform ownership verified", platformSettings],
  verification_removed: ["Platform verification removed", platformSettings],
  platform_disconnected: ["Platform disconnected", platformSettings],
  support_reply: ["New reply from support", "/contact/tickets"],
  support_status: ["Support ticket status changed", "/contact/tickets"],
} as const;

export function RecentActivity({
  items,
}: {
  items?: CandidateDashboardData["activity"];
}) {
  return (
    <Card as="section">
      <CardContent className="space-y-2">
        <h2 className="font-semibold">Recent activity</h2>
        {!items ? (
          <Alert variant="warning">
            Recent activity is temporarily unavailable.
          </Alert>
        ) : !items.length ? (
          <p className={`text-sm ${muted}`}>
            No account activity recorded yet.
          </p>
        ) : (
          <ol className="ml-1 border-l border-line pl-4">
            {items.map(({ id, kind, platform, at }) => {
              const [label, href] = activityLabels[kind];
              return (
                <li
                  key={id}
                  className="relative flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-5 top-3.5 size-2 rounded-full border border-accent bg-surface"
                  />
                  <Link className={linkStyle} href={href}>
                    {platform
                      ? `${PLATFORM_METADATA[platform].displayName} · `
                      : ""}
                    {label}
                  </Link>
                  <time className={`text-xs ${muted}`} dateTime={at}>
                    {reportDate(at)}
                  </time>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
