import type { Metadata } from "next";
import { PublicNav } from "../../components/nav/PublicNav";
import { PublicFooter } from "../../components/nav/PublicFooter";
import { RoleWeights } from "../../components/RoleWeights";
import { PageHeader, SectionHeader } from "../../components/ui/PageLayout";

export const metadata: Metadata = {
  title: "Scoring methodology and limitations",
  description:
    "How DevRank evaluates role-specific evidence, and how to interpret score, readiness and Data Trust.",
};

const sections = [
  ["role-weights", "Role weights"],
  ["evidence-quality", "Evidence sources"],
  ["readiness", "Readiness"],
  ["data-trust", "Data Trust and evidence sources"],
  ["validation-limits", "Validation and limitations"],
] as const;

export default function MethodologyPage() {
  return (
    <>
      <PublicNav />
      <main
        id="main-content"
        tabIndex={-1}
        className="site-container space-y-5 py-7 sm:py-10"
      >
        <PageHeader
          title="Scoring methodology"
          description="DevRank evaluates available evidence for one developer role at a time. Each assessment shows a score out of 100, how that evidence meets the role’s rules, and how much of it DevRank could fetch or check."
        />
        <div className="methodology-grid text-sm leading-relaxed text-foreground-muted">
          <nav className="methodology-nav" aria-label="On this page">
            {sections.map(([href, label]) => (
              <a
                className="flex min-h-8 items-center hover:underline"
                key={href}
                href={"#" + href}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="min-w-0 max-w-4xl space-y-4 [&>section]:space-y-3 [&>section]:p-4 sm:[&>section]:p-5">
            <section className="ui-card" aria-labelledby="role-weights">
              <SectionHeader id="role-weights">
                Default role weights
              </SectionHeader>
              <p>
                Each role puts more weight on the work most relevant to it. The
                table shows the default role rules. Private exploratory scores
                use version 2. Version 3 scores for recruiters and shared
                reports use only fetched evidence tied to verified accounts. URL
                checks establish reachability alone, so version 3 excludes them
                for everyone and scales the remaining weights to 100%.
              </p>
              <RoleWeights />
              <details className="border-t border-line pt-3">
                <summary className="cursor-pointer font-semibold text-foreground">
                  Scoring formulas and versions
                </summary>
                <p className="mt-2">
                  Both versions use deterministic formulas. Each repository
                  component uses the strongest eligible repository. Coding
                  Profile uses the strongest eligible coding platform. Each
                  assessment records its scoring version and the role-rule
                  version it used.
                </p>
                <p className="mt-2">
                  AI feedback is advisory. The scoring formulas and role rules
                  determine the score and readiness.
                </p>
              </details>
            </section>

            <section className="ui-card" aria-labelledby="evidence-quality">
              <SectionHeader id="evidence-quality">
                Where the evidence comes from
              </SectionHeader>
              <dl className="space-y-3 [&_dt]:font-semibold [&_dt]:text-foreground">
                <div>
                  <dt>GitLab and HackerRank</dt>
                  <dd>
                    GitLab OAuth verifies a linked identity. Public projects
                    contribute repository signals. Identical Git trees count
                    once across hosts. Project commits do not establish
                    authorship or contribute to GitHub activity. Missing
                    authored activity can leave the assessment incomplete.
                    HackerRank statistics, SQL badges, skills and certifications
                    are self-reported and private. Only coding statistics enter
                    the exploratory formula.
                  </dd>
                </div>
                <div>
                  <dt>Repositories and GitHub activity</dt>
                  <dd>
                    Eligible public repositories can show technical signals such
                    as routes, schemas, tests, CI and containers. Small projects
                    can earn credit. Starter-only projects are excluded and
                    identical Git trees are counted once.
                  </dd>
                </div>
                <div>
                  <dt>Coding profiles</dt>
                  <dd>
                    Fetched and self-reported statistics retain their source
                    labels. Ownership verification is shown separately.
                  </dd>
                </div>
                <div>
                  <dt>Live projects</dt>
                  <dd>
                    Deployment checks measure reachability and TLS at the time
                    of the probe. Design quality and authorship require separate
                    evidence.
                  </dd>
                </div>
              </dl>
              <details className="border-t border-line pt-3">
                <summary className="cursor-pointer font-semibold text-foreground">
                  Scan limits and scoring adjustments
                </summary>
                <p className="mt-2">
                  Confirmed trivial implementations have capped contributions
                  and do not count toward repository minimums. Repetitive commit
                  history can reduce GitHub Activity when the complete history
                  is available. Other similarity flags are advisory and can
                  reflect legitimate reuse. A deployment probe awards up to 50
                  raw points for its component.
                </p>
              </details>
            </section>

            <section className="ui-card" aria-labelledby="readiness">
              <SectionHeader id="readiness">
                How to read experimental readiness
              </SectionHeader>
              <dl className="divide-y divide-line [&>div]:grid [&>div]:gap-0.5 [&>div]:py-2 sm:[&>div]:grid-cols-[10rem_minmax(0,1fr)] [&_dt]:font-semibold [&_dt]:text-foreground">
                <div>
                  <dt>Ready</dt>
                  <dd>
                    At least 75 points and observations for every required
                    component.
                  </dd>
                </div>
                <div>
                  <dt>Trainable</dt>
                  <dd>
                    At least 50 points when the assessment falls short of Ready.
                  </dd>
                </div>
                <div>
                  <dt>Needs Growth</dt>
                  <dd>Below 50 points with the baseline evidence present.</dd>
                </div>
                <div>
                  <dt>Insufficient Data</dt>
                  <dd>
                    The baseline takes precedence. Default rules require GitHub
                    or GitLab evidence and one eligible repository, or two for
                    Full Stack.
                  </dd>
                </div>
              </dl>
              <details className="border-t border-line pt-3">
                <summary className="cursor-pointer font-semibold text-foreground">
                  Missing, unavailable and measured zero
                </summary>
                <p className="mt-2">
                  Missing means no source was supplied. Unavailable means the
                  source could not produce a result. A measured zero keeps its
                  weight. In private version 2, required components without an
                  observation also keep their weight and contribute zero.
                  Optional weight is redistributed proportionally to observed
                  components.
                </p>
                <p className="mt-2">
                  In version 2, redistribution can raise a score when a weaker
                  optional observation becomes unavailable. In one offline
                  Frontend comparison, losing a successful deployment
                  observation changed 69.38 (Trainable) to 75.83 (Ready), while
                  evidence coverage fell. Version 3 gives 75.83 either way. All
                  in-scope components keep their share. Missing optional
                  evidence earns no points. Missing required evidence or
                  unavailable weighted observations lead to Insufficient Data.
                </p>
              </details>
            </section>

            <section className="ui-card" aria-labelledby="data-trust">
              <SectionHeader id="data-trust">
                Data Trust and evidence sources
              </SectionHeader>
              <p>
                Data Trust describes where the selected observations came from.
                Even one fetched observation can yield 100%. Review evidence
                coverage, freshness and direct account ownership separately.
              </p>
              <details className="border-t border-line pt-3">
                <summary className="cursor-pointer font-semibold text-foreground">
                  What the Data Trust ratio counts
                </summary>
                <p className="mt-2">
                  The numerator counts one combined GitHub and GitLab
                  observation when a repository component is observed, each
                  selected fetched coding-platform observation, and one
                  deployment observation when the scorer observes a reachability
                  result. The denominator adds each selected self-reported
                  coding-platform observation. With no selected observations,
                  Data Trust is unavailable.
                </p>
              </details>
            </section>

            <section className="ui-card" aria-labelledby="validation-limits">
              <SectionHeader id="validation-limits">
                Validation and limitations
              </SectionHeader>
              <p>
                Private work, platform access limits, failed checks and
                incomplete scans can leave gaps. Older observations can be
                marked stale. Review the component breakdown and use a separate
                technical assessment for hiring decisions.
              </p>
              <p>
                The offline benchmark compared three scoring versions using 12
                synthetic profiles and 76 paired comparisons across four roles.
                It included zero independent human-reviewed assessments.
                Accuracy against technical reviews and fairness across candidate
                populations remain unvalidated.
              </p>
            </section>
          </div>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
