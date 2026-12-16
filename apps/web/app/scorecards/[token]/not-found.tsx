import Link from "../../../components/nav/GuardedLink";
import { PageHeader } from "../../../components/ui/PageLayout";

export default function ScorecardNotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="site-container min-h-[55vh] max-w-xl py-8 sm:py-10"
    >
      <div className="ui-card space-y-4 p-4 sm:p-5">
        <PageHeader
          title="Scorecard unavailable"
          description="The link may be invalid, expired or revoked. Ask the developer whether they can share a current link."
        />
        <Link className="action action-secondary" href="/">
          Back to home
        </Link>
      </div>
    </main>
  );
}
