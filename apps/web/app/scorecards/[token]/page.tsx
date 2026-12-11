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
        <header className="page-heading">
          <h1>Shared developer scorecard</h1>
        </header>
        <Alert variant="error">
          The scorecard is temporarily unavailable. Reload this page to try
          again.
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
      <header className="page-heading">
        <h1>Shared developer scorecard</h1>
      </header>
      <ScoreSummary score={score} />
      <p className={`ui-card px-4 py-3 text-xs ${muted}`}>
        Link expires{" "}
        <time dateTime={score.expiresAt}>{reportDate(score.expiresAt)}</time>.
      </p>
    </main>
  );
}
