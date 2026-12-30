import { auth } from "@clerk/nextjs/server";
import { PublicNav } from "../components/nav/PublicNav";
import { PublicFooter } from "../components/nav/PublicFooter";
import Link from "../components/nav/GuardedLink";
import { Icon, type IconName } from "../components/ui/Icon";
import { clerkConfigured } from "../lib/auth-config";
import { WeightPreview } from "../components/WeightPreview";

const workflow = [
  {
    icon: "git",
    title: "Connect your work",
    detail:
      "Choose a target role and link coding profiles, public repositories and live projects.",
  },
  {
    icon: "chart",
    title: "Review your assessment",
    detail:
      "See your score, role readiness and the evidence behind each result, including where evidence is missing.",
  },
  {
    icon: "shield",
    title: "Choose what to share",
    detail:
      "Share a scorecard by link or opt in to recruiter discovery. Each has its own controls.",
  },
] satisfies { icon: IconName; title: string; detail: string }[];

export default async function HomePage() {
  const signedIn = clerkConfigured && Boolean((await auth()).userId);
  return (
    <>
      <PublicNav signedIn={signedIn} />
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero border-b border-line">
          <div className="site-container landing-hero-grid">
            <div>
              <h1>
                Developer evaluations backed by <span>real work.</span>
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-foreground-muted">
                DevRank turns coding profiles and project evidence into
                role-specific assessments. Developers choose what to share.
                Recruiters review candidates who opt in.
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link
                  className="action action-primary"
                  prefetch={false}
                  href={signedIn ? "/workspace" : "/sign-up"}
                >
                  {signedIn ? "Open workspace" : "Start your evaluation"}
                  <Icon name="arrow" />
                </Link>
                <Link
                  className="action action-secondary"
                  prefetch={false}
                  href="/become-a-recruiter"
                >
                  Become a recruiter
                </Link>
              </div>
            </div>
            <WeightPreview />
          </div>
        </section>
        <section
          className="site-container py-8 sm:py-11"
          aria-labelledby="workflow"
        >
          <h2 id="workflow" className="text-2xl tracking-tight">
            How DevRank works
          </h2>
          <ol className="mt-4 grid gap-3 md:grid-cols-3">
            {workflow.map(({ icon, title, detail }) => (
              <li
                key={title}
                className="ui-card grid content-start gap-4 p-5 sm:p-6"
              >
                <span className="icon-tile">
                  <Icon name={icon} />
                </span>
                <div>
                  <h3 className="text-lg tracking-tight">{title}</h3>
                  <p className="mt-1 text-sm text-foreground-muted">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section
          className="site-container pb-10"
          aria-labelledby="assessment-contents"
        >
          <header className="mb-1 flex items-center gap-3 border-b border-line pb-4">
            <span className="icon-tile">
              <Icon name="file" />
            </span>
            <h2 id="assessment-contents" className="text-lg">
              What an assessment shows
            </h2>
          </header>
          <dl className="grid gap-4 text-sm md:grid-cols-3">
            <div className="space-y-1 py-3">
              <dt className="font-semibold">Developer Score</dt>
              <dd className="text-foreground-muted">
                A breakdown of how each component contributes for your role.
              </dd>
            </div>
            <div className="space-y-1 py-3">
              <dt className="font-semibold">Role readiness</dt>
              <dd className="text-foreground-muted">
                How the available evidence meets the role’s assessment rules.
              </dd>
            </div>
            <div className="space-y-1 py-3">
              <dt className="font-semibold">Evidence quality</dt>
              <dd className="text-foreground-muted">
                What DevRank could observe, where the data came from and where
                there are gaps.
              </dd>
            </div>
          </dl>
          <Link
            className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent underline underline-offset-4"
            href="/methodology"
          >
            Explore the scoring methodology <Icon name="arrow" />
          </Link>
        </section>
        <section
          className="border-t border-line bg-surface"
          aria-label="Candidate and recruiter workspaces"
        >
          <div className="site-container grid gap-5 py-8 sm:grid-cols-2 sm:py-11">
            <article className="min-w-0 space-y-2 sm:pr-6">
              <h2 className="text-lg">For developers</h2>
              <p className="max-w-md text-sm text-foreground-muted">
                Evaluate your work for software engineering, frontend, backend
                or full stack. Use the evidence breakdown and advisory feedback
                to decide what to improve.
              </p>
              <Link
                className="action action-secondary"
                prefetch={false}
                href={signedIn ? "/workspace" : "/sign-up"}
              >
                {signedIn ? "Open workspace" : "Create a developer account"}
              </Link>
            </article>
            <article className="min-w-0 space-y-2 sm:border-l sm:border-line sm:pl-6">
              <h2 className="text-lg">For recruiters</h2>
              <p className="max-w-md text-sm text-foreground-muted">
                Create jobs, review and compare opted-in candidates, and track
                interview decisions. Use DevRank alongside your own technical
                assessment.
              </p>
              <Link
                className="action action-secondary"
                prefetch={false}
                href="/become-a-recruiter"
              >
                Apply for recruiting access
              </Link>
            </article>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
