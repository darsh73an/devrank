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
        className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-700"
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
            className="rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-slate-100 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-800 dark:hover:bg-slate-800 dark:aria-[current=page]:bg-blue-950 dark:aria-[current=page]:text-blue-300"
          >
            {tabTitles[tab]}
          </Link>
        ))}
      </nav>
      {children}
    </section>
  );
}
