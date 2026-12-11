import {
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
} from "@devrank/contracts";
import type { Metadata } from "next";
import { PublicNav } from "../../components/nav/PublicNav";
import { PublicFooter } from "../../components/nav/PublicFooter";

export const metadata: Metadata = {
  title: "Scoring methodology and limitations",
  description:
    "How DevRank combines role-specific evidence into a Developer Score, what readiness and Data Trust mean, and what validation has established so far.",
};

export default function MethodologyPage() {
  return (
    <>
      <PublicNav minimal />

      <main
        id="main-content"
        tabIndex={-1}
        className="site-container methodology-grid py-7 text-sm leading-relaxed text-foreground-muted sm:py-10"
      >
        <nav className="methodology-nav" aria-label="On this page">
          <p className="mb-2 text-xs font-semibold text-foreground-muted">
            On this page
          </p>
          <a href="#role-weights">Score calculation</a>
          <a href="#readiness">Readiness</a>
          <a href="#data-trust">Data Trust Score</a>
          <a href="#evidence-quality">Evidence quality</a>
          <a href="#validation-limits">Validation limitations</a>
        </nav>
        <article className="min-w-0 max-w-4xl space-y-5">
          <header className="page-heading mb-6">
            <h1>Scoring methodology and limitations</h1>
            <p className="max-w-2xl text-base">
              DevRank evaluates the evidence available for one developer role in
              one assessment. The Developer Score is a weighted score out of
              100. Readiness describes how the available evidence meets the
              role’s rules.
            </p>
          </header>

          <section
            className="ui-card space-y-3 p-4 sm:p-5"
            aria-labelledby="role-weights"
          >
            <h2
              id="role-weights"
              className="text-xl font-semibold text-foreground"
            >
              How the score is calculated
            </h2>
            <p>
              Scoring version 2 uses fixed formulas for coding activity, project
              depth, and role-specific technical signals. Each repository
              component uses the strongest eligible repository, and Coding
              Profile uses the strongest eligible coding platform. AI feedback
              is advisory. Each completed assessment records its scoring and
              role-rule versions.
            </p>
            <div
              className="workspace-table"
              role="region"
              aria-label="Default role weights"
              tabIndex={0}
            >
              <table className="w-full border-collapse text-left">
                <caption className="bg-canvas px-3 py-2 text-left font-semibold text-foreground">
                  Default role weights
                </caption>
                <thead className="bg-surface-muted text-foreground">
                  <tr>
                    <th scope="col" className="p-3">
                      Role
                    </th>
                    <th scope="col" className="p-3">
                      Components and weights
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {DeveloperRoleSchema.options.map((role) => {
                    const { shortLabel, primaryEvaluationFocus } =
                      DEVELOPER_ROLE_METADATA[role];
                    return (
                      <tr key={role} className="border-b border-line align-top">
                        <th
                          scope="row"
                          className="p-3 font-medium text-foreground"
                        >
                          {shortLabel}
                        </th>
                        <td className="p-3">{primaryEvaluationFocus}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section
            className="ui-card space-y-3 p-4 sm:p-5"
            aria-labelledby="readiness"
          >
            <h2
              id="readiness"
              className="text-xl font-semibold text-foreground"
            >
              Readiness and missing evidence
            </h2>
            <p>
              The default rules use 75 for Ready and 50 for Trainable. Scores
              below 50 are Needs Growth. Ready also requires observations for
              every required component. Insufficient Data takes precedence when
              a run falls short of the role’s baseline evidence requirements.
              The default rules require GitHub evidence and one eligible
              repository, or two eligible repositories for Full Stack.
            </p>
            <p>
              Missing evidence means no source was supplied. Unavailable
              evidence means a source was supplied but the assessment could
              establish neither a positive result nor a measured zero. A
              measured zero keeps its weight. Required components without an
              observation reserve their weight and contribute zero points.
              Optional components without an observation release their weight to
              the observed components in proportion to their configured weights.
            </p>
            <p>
              This redistribution can raise a score when a weaker optional
              observation becomes unavailable. In the synthetic Frontend
              example, losing a reachable deployment result moved the score from
              69.38 (Trainable) to 75.83 (Ready) even though evidence coverage
              decreased.
            </p>
          </section>

          <section
            className="ui-card space-y-3 p-4 sm:p-5"
            aria-labelledby="data-trust"
          >
            <h2
              id="data-trust"
              className="text-xl font-semibold text-foreground"
            >
              Data Trust Score
            </h2>
            <p>
              Data Trust measures the share of selected observations that come
              from fetched data or a deployment check, compared with all
              selected observations including self-reported stats. It counts a
              combined GitHub observation, one selected observation per coding
              platform, and one deployment observation when available. The ratio
              is unavailable when there are no observations.
            </p>
            <p>
              A high ratio can come from a small set of fetched observations.
              Account ownership and evidence freshness are shown separately. Use
              those details and the evidence coverage alongside the ratio.
            </p>
          </section>

          <section
            className="ui-card space-y-3 p-4 sm:p-5"
            aria-labelledby="evidence-quality"
          >
            <h2
              id="evidence-quality"
              className="text-xl font-semibold text-foreground"
            >
              Evidence quality
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Repository scans check supported files for signals such as
                routes, schemas, tests, CI, and container setup. The scanner
                excludes starter-only projects and avoids counting identical Git
                trees twice. Small implementations can earn credit.
              </li>
              <li>
                Confirmed trivial implementations have a contribution cap and
                supply no credit toward repository minimums. A complete
                repetitive commit history can reduce GitHub Activity. Other
                similarity flags are advisory and can reflect legitimate reuse.
              </li>
              <li>
                A deployment check measures reachability at the time of the
                probe and whether it uses TLS. It can award up to 50 raw points
                for that component. Application quality and authorship require
                separate evidence.
              </li>
              <li>
                Fetched and self-reported results retain their source labels.
                Platform access limits, failed checks, and incomplete scans can
                leave gaps. Older observations can be marked stale.
              </li>
            </ul>
          </section>

          <section
            className="ui-card space-y-3 p-4 sm:p-5"
            aria-labelledby="validation-limits"
          >
            <h2
              id="validation-limits"
              className="text-xl font-semibold text-foreground"
            >
              Validation limitations
            </h2>
            <p>
              The offline benchmark tested 12 synthetic profiles and 44 paired
              evidence comparisons across the four roles. It compared two
              scoring versions and examined the effects of changes in evidence
              availability, repository size, and platform usage.
            </p>
            <p>
              The benchmark included zero independent human-reviewed
              assessments. Accuracy against technical reviews and fairness
              across candidate populations remain unvalidated. Private work,
              platform access, and scan coverage can affect the evidence
              available. Interpret a score alongside its component breakdown and
              use an independent technical assessment for hiring decisions.
            </p>
          </section>
        </article>
      </main>
      <PublicFooter />
    </>
  );
}
