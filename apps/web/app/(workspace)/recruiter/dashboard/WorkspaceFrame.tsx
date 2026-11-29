import Link from "next/link";
import type { ReactNode } from "react";
import { tabs, tabTitles, type Tab, workspaceUrl } from "./queries";
import { muted } from "./ui";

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
    <section className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl">Recruiter dashboard</h1>
        {(company || title) && (
          <p className={`break-words text-sm ${muted}`}>
            {[company, title].filter(Boolean).join(" · ")}
          </p>
        )}
      </header>
      <nav
        aria-label="Recruiter dashboard views"
        className="flex flex-wrap gap-1.5 border-b border-line pb-2"
      >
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
            className="rounded-md px-2.5 py-1.5 text-sm font-medium text-foreground-muted hover:bg-surface-muted hover:text-foreground aria-[current=page]:bg-accent-subtle aria-[current=page]:text-accent"
          >
            {tabTitles[tab]}
          </Link>
        ))}
      </nav>
      {children}
    </section>
  );
}
