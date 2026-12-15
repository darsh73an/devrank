import { WorkspaceNav } from "../../../../components/nav/WorkspaceNav";
import Link from "../../../../components/nav/GuardedLink";
import type { ReactNode } from "react";
import { tabs, tabTitles, type Tab, workspaceUrl } from "./queries";
import { Icon, type IconName } from "../../../../components/ui/Icon";

const icons: Record<Tab, IconName> = {
  jobs: "briefcase",
  discovery: "search",
  pipeline: "pipeline",
  calibration: "chart",
};

export function WorkspaceFrame({
  company,
  title,
  view,
  job,
  blindReview,
  children,
}: {
  company?: string | null;
  title?: string | null;
  view: Tab;
  job?: string;
  blindReview?: string;
  children: ReactNode;
}) {
  return (
    <div className="workspace-grid">
      <WorkspaceNav label="Recruiter dashboard views">
        {tabs.map((tab) => (
          <Link
            prefetch={false}
            key={tab}
            aria-current={view === tab ? "page" : undefined}
            href={workspaceUrl({
              tab,
              job: tab === "calibration" ? undefined : job,
              blindReview:
                tab === "discovery" || tab === "pipeline"
                  ? blindReview
                  : undefined,
            })}
            className="rail-link"
          >
            <Icon name={icons[tab]} />
            {tabTitles[tab]}
          </Link>
        ))}
      </WorkspaceNav>
      <section className="workspace-content space-y-5">
        <header className="page-heading">
          <h1>
            {tabTitles[view] === "Jobs" ? "Job listings" : tabTitles[view]}
          </h1>
          {(company || title) && (
            <p>{[company, title].filter(Boolean).join(" · ")}</p>
          )}
        </header>
        {children}
      </section>
    </div>
  );
}
