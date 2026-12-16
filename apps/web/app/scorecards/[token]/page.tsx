import { notFound } from "next/navigation";
import { ScorecardTokenSchema } from "@devrank/contracts";
import { ApiClientError, requestApi } from "../../../lib/api";
import { ScoreSummary } from "../../(workspace)/candidate/dashboard/ScoreSummary";
import { publicScorecardResponse } from "../../(workspace)/candidate/dashboard/data";
import {
  muted,
  reportDate,
} from "../../(workspace)/candidate/dashboard/score-format";
import { Alert } from "../../../components/ui";
import Link from "../../../components/nav/GuardedLink";
import { PageHeader } from "../../../components/ui/PageLayout";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Shared developer scorecard",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default async function PublicScorecardPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const token = ScorecardTokenSchema.safeParse((await params).token).data;
  if (!token) notFound();
  let score;
  try {
    score = await requestApi(
      `/api/v1/public/scorecards/${token}`,
      undefined,
      publicScorecardResponse,
    );
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) notFound();
    if (!(error instanceof ApiClientError)) throw error;
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-h-[55vh] max-w-3xl space-y-5 px-4 py-8 sm:px-6"
      >
        <PageHeader title="Shared developer scorecard" />
        <Alert variant="error">
          The scorecard is temporarily unavailable.{" "}
          <a className="underline" href="">
            Try again
          </a>
        </Alert>
      </main>
    );
  }
  return (
    <main
      id="main-content"
      className="mx-auto min-h-[55vh] max-w-3xl space-y-5 px-4 py-8 sm:px-6"
      tabIndex={-1}
    >
      <PageHeader
        title="Shared developer scorecard"
        description="A snapshot of one role assessment shared by the developer."
      />
      <ScoreSummary score={score} compact />
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-4 py-3 text-sm ${muted}`}
      >
        <p>
          Link expires{" "}
          <time dateTime={score.expiresAt}>{reportDate(score.expiresAt)}</time>.
        </p>
        <Link className="font-medium text-accent underline" href="/methodology">
          How to interpret this score
        </Link>
      </div>
    </main>
  );
}
