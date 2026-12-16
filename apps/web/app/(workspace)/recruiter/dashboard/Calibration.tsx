import { Badge, EmptyState } from "../../../../components/ui";
import type { Calibration } from "./data";
import {
  cell,
  componentLabel,
  muted,
  Panel,
  roleLabel,
  Table,
  tableHeader,
} from "./ui";

export function CalibrationView({ data }: { data: Calibration }) {
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-heading">Reporting eligibility</h2>
        <Badge variant={data.status === "available" ? "success" : "default"}>
          {data.status === "available"
            ? "Reportable cohorts"
            : "Insufficient sample"}
        </Badge>
      </div>
      <p className={`text-sm ${muted}`}>
        Each metric needs at least {data.minimumSampleSize} distinct candidates
        with eligible interview outcomes, including at least two hires and two
        rejections. Cohorts use pinned assessments under the same scoring
        policy.
      </p>
      {data.status === "available" && data.cohorts.length ? (
        <>
          <p className={`text-xs ${muted}`}>
            Correlation ranges from −1 to +1 and describes the observed outcomes
            in each cohort. Use the sample size and scoring policy when
            interpreting results.
          </p>
          {data.cohorts.map((cohort) => (
            <section
              key={`${cohort.role}-${cohort.scoringVersion}-${cohort.scoringRuleVersion}-${cohort.scoringRuleHash}`}
              className="space-y-2 rounded-lg border border-line bg-canvas p-3"
            >
              <h3 className="text-sm font-semibold">
                {roleLabel(cohort.role)} · Formula {cohort.scoringVersion} ·
                Rule {cohort.scoringRuleVersion}
              </h3>
              <p className={`text-xs ${muted}`}>
                Policy {cohort.scoringRuleHash.slice(0, 12)}
              </p>
              <Table label={`Calibration for ${roleLabel(cohort.role)}`}>
                <thead className="bg-surface-muted">
                  <tr>
                    {["Metric", "Candidates", "Correlation"].map((label) => (
                      <th className={tableHeader} key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {cohort.metrics.map((metric) => (
                    <tr key={metric.key}>
                      <th scope="row" className={`${cell} text-left`}>
                        {metric.key === "overallScore"
                          ? "Developer Score"
                          : componentLabel(metric.key)}
                      </th>
                      <td className={`${cell} tabular-nums`}>
                        {metric.sampleSize}
                      </td>
                      <td className={`${cell} tabular-nums`}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-[3.5rem]">
                            {metric.correlation.toFixed(3)}
                          </span>
                          <span
                            className="correlation-track"
                            aria-hidden="true"
                          >
                            <span
                              className={
                                metric.correlation < 0
                                  ? "correlation-negative"
                                  : "correlation-positive"
                              }
                              style={{
                                width: `${Math.abs(metric.correlation) * 50}%`,
                              }}
                            />
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
          ))}
        </>
      ) : (
        <EmptyState title="No cohorts meet the reporting threshold yet." />
      )}
    </Panel>
  );
}
