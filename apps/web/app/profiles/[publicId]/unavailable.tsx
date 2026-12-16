import Link from "../../../components/nav/GuardedLink";
import { PageHeader } from "../../../components/ui/PageLayout";

export function ProfileUnavailable({
  temporary = false,
}: {
  temporary?: boolean;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="site-container min-h-[55vh] max-w-xl py-8 sm:py-10"
    >
      <div className="ui-card space-y-4 p-4 sm:p-5">
        <PageHeader
          title="Professional profile unavailable"
          description={
            temporary
              ? "DevRank could not load this profile."
              : "This link is invalid or the profile is no longer shared."
          }
        />
        {temporary ? (
          <a className="action action-primary" href="">
            Try again
          </a>
        ) : (
          <Link className="action action-secondary" href="/">
            Back to home
          </Link>
        )}
      </div>
    </main>
  );
}
