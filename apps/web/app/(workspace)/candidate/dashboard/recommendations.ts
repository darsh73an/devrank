import {
  PLATFORM_METADATA,
  platformCapabilities,
  platformOwnershipStatus,
  type CandidateDashboardData,
  type CollectionStatusResponse,
  type PlatformAccount,
} from "@devrank/contracts";
import type { Report } from "./data";

export const platformSettings = "/settings/connected-accounts";
export const evaluationSetup = "/candidate/onboarding";
export const profileEditor = "/candidate/profile";

type Recommendation = {
  title: string;
  reason: string;
  href: string;
  action: string;
};

export function recommendNextSteps({
  context,
  evaluation,
  accounts,
  report,
  setupPending,
}: {
  context?: CandidateDashboardData;
  evaluation?: CollectionStatusResponse;
  accounts?: PlatformAccount[];
  report?: Report | null;
  setupPending: boolean;
}) {
  const items: Recommendation[] = [];
  if (setupPending) {
    items.push({
      title: "Finish evaluation setup",
      reason:
        "Choose a target role, review permissions, and link the evidence you want DevRank to assess.",
      href: evaluationSetup,
      action: "Continue setup",
    });
  } else if (evaluation?.latestRun?.status === "failed") {
    items.push({
      title: "Review the failed evaluation",
      reason:
        "Review the worker status and any reported platform issues before retrying.",
      href: "#evaluation",
      action: "Review evaluation",
    });
  } else if (evaluation && !evaluation.latestRun) {
    items.push({
      title: "Run your first evaluation",
      reason:
        "An evaluation turns your linked evidence into a role-specific assessment.",
      href: "#evaluation",
      action: "Open evaluation",
    });
  }

  const missingRequired =
    report?.latestScore?.componentBreakdown.filter(({ key }) =>
      report.evidence.missingRequiredComponents.includes(key),
    ) ?? [];
  if (missingRequired.length) {
    items.push({
      title: "Fill required evidence gaps",
      reason: `This assessment is missing evidence for ${missingRequired.map(({ label }) => label).join(", ")}. Required gaps affect interview readiness.`,
      href: "#evidence-coverage",
      action: "Review coverage",
    });
  } else if (report?.latestScore?.isInsufficientData) {
    items.push({
      title: "Add assessment evidence",
      reason:
        "The evaluation withheld the overall score because the evidence did not meet the role’s minimum requirements.",
      href: "#evidence-coverage",
      action: "Review coverage",
    });
  }

  const disconnected = context?.activity.find(
    ({ kind, platform }) =>
      kind === "platform_disconnected" &&
      platform &&
      accounts &&
      !accounts.some((account) => account.platform === platform),
  )?.platform;
  if (disconnected) {
    items.push({
      title: `Reconnect ${PLATFORM_METADATA[disconnected].displayName}`,
      reason:
        "This account was disconnected. Relink it if you want future evaluations to use its evidence.",
      href: platformSettings,
      action: "Manage connections",
    });
  }

  const verify = accounts?.filter(
    (account) =>
      platformOwnershipStatus(account) !== "verified" &&
      platformCapabilities()[account.platform].ownership !== "unavailable",
  );
  if (verify?.length) {
    items.push({
      title: "Verify linked developer accounts",
      reason: `Confirm ownership of ${verify.map(({ platform }) => PLATFORM_METADATA[platform].displayName).join(", ")} so reviewers can distinguish verified links from unverified ones.`,
      href: platformSettings,
      action: "Verify accounts",
    });
  }

  const stale =
    report &&
    [
      ...report.evidence.platformSnapshots,
      ...report.evidence.repositoryEvidences,
      ...report.evidence.deploymentVerifications,
    ].some(({ evidenceTrust }) => evidenceTrust?.freshness === "stale");
  if (stale) {
    const sources = report.evidence.evidenceTrust?.staleWarnings?.map(
      (warning) =>
        warning.kind === "platform"
          ? PLATFORM_METADATA[warning.platform].displayName
          : warning.kind === "repository"
            ? "repository scans"
            : "deployment checks",
    );
    items.push({
      title: "Review outdated assessment evidence",
      reason: `Check ${sources?.length ? sources.join(", ") : "the dated observations"} before requesting another evaluation. Refresh only if the evidence has changed.`,
      href: "#evidence-coverage",
      action: "Review evidence",
    });
  }

  const missingProfile = context?.profile.completeness.recommendations ?? [];
  if (missingProfile.length) {
    items.push({
      title: `Complete your professional profile${missingProfile.length > 1 ? ` (${missingProfile.length} sections)` : ""}`,
      reason: missingProfile[0].message,
      href: profileEditor,
      action: "Edit profile",
    });
  }

  const weakest =
    report?.latestScore?.overallScore == null
      ? undefined
      : report.latestScore.componentBreakdown
          .filter(
            ({ rawScore, isLowerBound }) => rawScore !== null && !isLowerBound,
          )
          .sort((a, b) => a.rawScore! - b.rawScore!)[0];
  if (
    weakest &&
    report?.latestScore?.componentBreakdown.some(
      ({ rawScore }) => rawScore !== null && rawScore > weakest.rawScore!,
    )
  ) {
    items.push({
      title: `Improve ${weakest.label}`,
      reason:
        "This was your lowest fully observed component score in this role. Review the evidence and points behind it.",
      href: `#component-${encodeURIComponent(weakest.key)}`,
      action: "View component",
    });
  }
  if (report?.feedbackReport) {
    items.push({
      title: "Review advisory feedback",
      reason:
        "Your saved feedback includes suggested actions based on the assessment evidence.",
      href: "#advisory-feedback",
      action: "Read feedback",
    });
  }
  return items;
}
