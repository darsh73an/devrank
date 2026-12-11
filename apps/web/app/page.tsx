import { auth } from "@clerk/nextjs/server";
import {
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
} from "@devrank/contracts";
import Link from "next/link";
import { RoleWeights } from "../components/RoleWeights";
import { PublicFooter } from "../components/nav/PublicFooter";
import { PublicNav } from "../components/nav/PublicNav";
import { Icon, type IconName } from "../components/ui/Icon";
import { clerkConfigured } from "../lib/auth-config";

const roleIcons: Record<
  (typeof DeveloperRoleSchema.options)[number],
  IconName
> = {
  sde: "code",
  frontend: "dashboard",
  backend: "git",
  full_stack: "pipeline",
};

const workflow = [
  {
    icon: "git",
    label: "Evidence sources",
    detail: "Coding profiles, repositories and live projects",
  },
  {
    icon: "chart",
    label: "Role assessment",
    detail: "Developer Score, readiness and Data Trust",
  },
  {
    icon: "search",
    label: "Candidate review",
    detail: "Discovery, comparison and interview tracking",
  },
] satisfies { icon: IconName; label: string; detail: string }[];

export default async function HomePage() {
  const signedIn = clerkConfigured && Boolean((await auth()).userId);
  return (
    <>
      <PublicNav signedIn={signedIn} />
      <main id="main-content" tabIndex={-1}>
        <section className="landing-hero">
          <div className="site-container landing-hero-grid">
            <div>
              <p className="section-label flex items-center gap-2">
                <Icon name="shield" /> Evidence-based developer assessment
              </p>
              <h1 className="mt-4 max-w-xl">
                Evaluate developers by{" "}
                <span className="text-accent">the work they do.</span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-foreground-muted">
                Turn coding profiles, repositories and live projects into
                role-specific assessments. Trace each score to the work behind
                it.
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link
                  className="action action-primary"
                  href={signedIn ? "/workspace" : "/sign-up"}
                >
                  {signedIn ? "Open workspace" : "Get started"}{" "}
                  <Icon name="arrow" />
                </Link>
                <Link className="action action-secondary" href="/methodology">
                  Explore methodology
                </Link>
              </div>
            </div>
            <RoleWeights />
          </div>
        </section>
        <section className="workflow-band" aria-label="Assessment workflow">
          <ol className="site-container grid sm:grid-cols-3">
            {workflow.map(({ icon, label, detail }) => (
              <li key={label} className="flex items-start gap-3">
                <span className="icon-tile">
                  <Icon name={icon} />
                </span>
                <div>
                  <h2 className="text-sm">{label}</h2>
                  <p className="mt-1 text-xs text-foreground-muted">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section
          className="site-container py-7 sm:py-9"
          aria-labelledby="roles"
        >
          <h2 id="roles" className="text-2xl tracking-tight">
            Assess for the role
          </h2>
          <p className="mt-1 text-sm text-foreground-muted">
            Each role weights the evidence most relevant to its work.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DeveloperRoleSchema.options.map((role) => {
              const { label, description } = DEVELOPER_ROLE_METADATA[role];
              return (
                <article key={role} className="role-card ui-card p-4">
                  <span className="icon-tile mb-3">
                    <Icon name={roleIcons[role]} />
                  </span>
                  <h3 className="text-sm">{label}</h3>
                  <p className="mt-1 text-sm text-foreground-muted">
                    {description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
        <section
          className="border-t border-line bg-surface"
          aria-label="Candidate and recruiter tools"
        >
          <div className="site-container grid gap-3 py-6 sm:grid-cols-2">
            <article className="ui-card flex gap-3 p-4">
              <span className="icon-tile">
                <Icon name="user" />
              </span>
              <div>
                <h2 className="text-base">For candidates</h2>
                <p className="mt-1 max-w-md text-sm text-foreground-muted">
                  Verify platform ownership, track evaluation progress, explore
                  feedback and share a scorecard when you choose.
                </p>
              </div>
            </article>
            <article className="ui-card flex gap-3 p-4">
              <span className="icon-tile">
                <Icon name="briefcase" />
              </span>
              <div>
                <h2 className="text-base">For recruiters</h2>
                <p className="mt-1 max-w-md text-sm text-foreground-muted">
                  Define hiring criteria, review candidates in blind mode,
                  compare evidence and track interview decisions.
                </p>
              </div>
            </article>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
