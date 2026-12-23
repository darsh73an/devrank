"use client";
import { preferenceExceptions } from "@devrank/contracts";

import Form from "next/form";
import { EmptyState } from "../../../../components/ui";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  CandidateReadinessSchema,
  CompareCandidatesSchema,
  DeveloperRoleSchema,
  DEVELOPER_ROLE_METADATA,
  ExperienceLevelSchema,
  EXPERIENCE_LEVEL_METADATA,
  PLATFORM_METADATA,
  PlatformSchema,
  platformCapabilities,
  type JobPosting,
  type PaginationMeta,
} from "@devrank/contracts";
import {
  EvidenceTrustBadges,
  VerifiedOwnership,
} from "../../../../components/EvidenceTrust";
import { Alert, Badge, Button } from "../../../../components/ui";
import { useOperation } from "../../../../lib/use-operation";
import { compare, shortlist } from "./actions";
import type { Candidate, Comparison } from "./data";
import {
  discoveryParams,
  downloadUrl,
  type Query,
  workspacePath,
  workspaceUrl,
} from "./queries";
import {
  ActionMessage,
  candidateName,
  cell,
  componentLabel,
  ComponentValue,
  Field,
  input,
  linkStyle,
  muted,
  Pagination,
  Panel,
  percent,
  reportDate,
  roleLabel,
  scoreLabel,
  scoreText,
  Table,
  tableHeader,
  TextTags,
  verifiedLabels,
} from "./ui";

const gapLabels = {
  missing: "Missing",
  unavailable: "Unavailable",
  partial: "Partial coverage",
  zero: "Observed zero",
} as const;

function AssessmentContext({
  candidate,
}: {
  candidate: Pick<Candidate, "evidenceTrust" | "scoringRevision">;
}) {
  const revision = candidate.scoringRevision;
  return (
    <div className="text-xs text-foreground-muted">
      Experimental · Evidence freshness{" "}
      {candidate.evidenceTrust?.freshness ??
        (candidate.evidenceTrust?.hasStaleEvidence ? "stale" : "unknown")}
      <div>
        {revision
          ? `Formula v${revision.scoringVersion} · rule v${revision.scoringRuleVersion} · ${revision.scoringRuleHash.slice(0, 8)}`
          : "Policy unknown"}
      </div>
    </div>
  );
}

function ReviewScore({ value }: { value: number | null }) {
  return (
    <div className="review-score">
      <strong>{scoreLabel(value)}</strong>
      {value !== null && (
        <meter
          className="score-meter block h-1.5 w-16 max-w-full"
          aria-label="Developer Score"
          min={0}
          max={100}
          value={value}
        />
      )}
    </div>
  );
}

function CandidateMatchSummary({ candidate }: { candidate: Candidate }) {
  const { matchSummary, skillOverlap, topSkills } = candidate;
  const { matched, missing } = skillOverlap;
  const otherSkills = topSkills.filter(
    (skill) =>
      !matched.some(
        (requirement) => requirement.toLowerCase() === skill.toLowerCase(),
      ),
  );
  const gaps = matchSummary?.componentGaps ?? [];
  const gapGroups = Object.entries(gapLabels).map(([kind, label]) => ({
    label,
    components: gaps
      .filter((gap) => gap.kind === kind)
      .map(({ key }) => componentLabel(key)),
  }));
  const missingPlatforms = matchSummary?.missingPlatforms.map(
    (platform) => PLATFORM_METADATA[platform].displayName,
  );
  const platformShortfall = matchSummary?.platformShortfall;
  const repositoryShortfall = matchSummary?.repositoryShortfall;

  return (
    <div className="space-y-1.5 text-xs">
      {!!matchSummary?.strengths.length && (
        <p>
          <strong>Top score contributions</strong>{" "}
          {matchSummary.strengths
            .map(
              ({ key, weightedScore }) =>
                `${componentLabel(key)} (+${scoreText(weightedScore)} pts)`,
            )
            .join(", ")}
        </p>
      )}
      {!candidate.scoredAt && <p className={muted}>No assessment yet.</p>}
      {!!matched.length && (
        <div className="space-y-0.5">
          <p className="font-semibold">
            Job skills supported by repository evidence
          </p>
          <TextTags values={matched} />
        </div>
      )}
      {!!missing.length && (
        <p className="text-caution">
          <strong>Unconfirmed job skills</strong> {missing.join(", ")}
        </p>
      )}
      {!!otherSkills.length && (
        <div className="space-y-0.5">
          <p className={muted}>Repository skills</p>
          <TextTags values={otherSkills} />
        </div>
      )}
      {(gaps.length > 0 ||
        !!missingPlatforms?.length ||
        !!platformShortfall ||
        !!repositoryShortfall) && (
        <ul className="space-y-0.5 text-caution">
          {gapGroups.map(
            ({ label, components }) =>
              components.length > 0 && (
                <li key={label}>
                  <strong>{label}</strong> {components.join(", ")}
                </li>
              ),
          )}
          {!!missingPlatforms?.length && (
            <li>
              Missing platform evidence for {missingPlatforms.join(", ")}.
            </li>
          )}
          {!!platformShortfall && (
            <li>Platform evidence shortfall of {platformShortfall}.</li>
          )}
          {!!repositoryShortfall && (
            <li>Repository evidence shortfall of {repositoryShortfall}.</li>
          )}
        </ul>
      )}
      {candidate.assessmentWithheldReason && (
        <p className={muted}>{candidate.assessmentWithheldReason}</p>
      )}
      {candidate.scoredAt && !candidate.evidenceAvailable && (
        <p className={muted}>No observed score components.</p>
      )}
    </div>
  );
}

function DiscoveryFilters({
  filters,
  job,
  blind,
}: {
  filters: Query;
  job?: JobPosting;
  blind: boolean;
}) {
  const value = (key: string) => String(filters[key] ?? "");
  const active = [
    value("search") && `Search: ${value("search")}`,
    value("targetRole") &&
      !job &&
      `Role: ${DEVELOPER_ROLE_METADATA[value("targetRole") as keyof typeof DEVELOPER_ROLE_METADATA]?.shortLabel ?? value("targetRole")}`,
    value("experienceLevel") && `Experience: ${value("experienceLevel")}`,
    value("readiness") && `Readiness: ${value("readiness")}`,
    value("minScore") && `Score ≥ ${value("minScore")}`,
    value("minDataTrust") && `Data Trust ≥ ${value("minDataTrust")}`,
    value("skills") && `Skills: ${value("skills")}`,
    value("freshness") && `Freshness · ${value("freshness")}`,
    value("verifiedPlatform") && `Platform: ${value("verifiedPlatform")}`,
    value("evidenceAvailable") &&
      (value("evidenceAvailable") === "true"
        ? "Observed evidence"
        : "No observed evidence"),
    value("sort") === "trust" && "Sort: Data Trust",
    value("sort") === "recent" && "Sort: Latest assessment",
  ].filter((entry): entry is string => Boolean(entry));
  return (
    <Form prefetch={false} action={workspacePath} className="space-y-3">
      <input type="hidden" name="tab" value="discovery" />
      {job && <input type="hidden" name="job" value={job.id} />}
      <Field
        name={
          blind
            ? "Search roles or skills"
            : "Search candidates, roles or skills"
        }
      >
        <input
          className={input}
          name="search"
          defaultValue={value("search")}
          maxLength={120}
        />
      </Field>
      <details className="rounded-lg border border-line bg-surface-muted px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">
          Filters and sorting
        </summary>
        <div className="grid gap-3 pb-4 sm:grid-cols-2 lg:grid-cols-3">
          {job && (
            <label className="text-sm">
              Listing preferences
              <select
                className={input}
                name="includeExceptions"
                defaultValue={value("includeExceptions") || "false"}
              >
                <option value="false">Match experience and readiness</option>
                <option value="true">Include exceptions</option>
              </select>{" "}
              Role and minimum published score remain required.
            </label>
          )}
          <Field name="Sort by">
            <select
              className={input}
              name="sort"
              defaultValue={value("sort") || "score"}
            >
              <option value="score">Developer Score</option>
              <option value="trust">Data Trust</option>
              <option value="recent">Most recent assessment</option>
            </select>
          </Field>
          <Field name="Review mode">
            <select
              className={input}
              name="blindReview"
              defaultValue={String(blind)}
              disabled={job?.blindReview}
            >
              <option value="true">Blind review</option>
              <option value="false">Named review</option>
            </select>
          </Field>
          <Field name="Readiness">
            <select
              className={input}
              name="readiness"
              defaultValue={value("readiness")}
            >
              <option value="">Any readiness</option>
              {CandidateReadinessSchema.options.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          {!job && (
            <Field name="Role">
              <select
                className={input}
                name="targetRole"
                defaultValue={value("targetRole")}
              >
                <option value="">Any role</option>
                {DeveloperRoleSchema.options.map((role) => (
                  <option key={role} value={role}>
                    {DEVELOPER_ROLE_METADATA[role].shortLabel}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field name="Experience">
            <select
              className={input}
              name="experienceLevel"
              defaultValue={value("experienceLevel")}
            >
              <option value="">Any level</option>
              {ExperienceLevelSchema.options.map((level) => (
                <option key={level} value={level}>
                  {EXPERIENCE_LEVEL_METADATA[level].label}
                </option>
              ))}
            </select>
          </Field>
          <Field name="Minimum score">
            <input
              className={input}
              name="minScore"
              type="number"
              min={0}
              max={100}
              step="any"
              defaultValue={value("minScore")}
            />
          </Field>
          <Field name="Minimum Data Trust (0–1)">
            <input
              className={input}
              name="minDataTrust"
              type="number"
              min={0}
              max={1}
              step="any"
              defaultValue={value("minDataTrust")}
            />
          </Field>
          <Field name="Skills, comma-separated">
            <input
              className={input}
              name="skills"
              defaultValue={value("skills")}
              maxLength={1220}
            />
          </Field>
          <Field name="Verified platform">
            <select
              className={input}
              name="verifiedPlatform"
              defaultValue={value("verifiedPlatform")}
            >
              <option value="">Any platform</option>
              {PlatformSchema.options
                .filter((platform) => {
                  // Historical LeetCode proofs can still be current.
                  if (platform === "leetcode") return true;
                  const capability = platformCapabilities()[platform];
                  return (
                    capability.ownership !== "unavailable" &&
                    capability.automaticMetrics !== "unavailable"
                  );
                })
                .map((item) => (
                  <option key={item} value={item}>
                    {PLATFORM_METADATA[item].displayName}
                  </option>
                ))}
            </select>
          </Field>
          <Field name="Evidence freshness">
            <select
              className={input}
              name="freshness"
              defaultValue={value("freshness")}
            >
              <option value="">Any freshness</option>
              <option value="fresh">Fresh</option>
              <option value="stale">Stale</option>
              <option value="unknown">Unknown</option>
            </select>
          </Field>
          <Field name="Evidence">
            <select
              className={input}
              name="evidenceAvailable"
              defaultValue={value("evidenceAvailable")}
            >
              <option value="">Any coverage</option>
              <option value="true">Observed evidence</option>
              <option value="false">No observed evidence</option>
            </select>
          </Field>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">Apply filters</Button>
        <p className={muted}>
          Readiness is experimental. Score order groups candidates by role and
          scoring policy. Unknown policies are unranked.
        </p>
        <Link
          prefetch={false}
          className={`text-sm ${linkStyle}`}
          href={workspaceUrl({
            tab: "discovery",
            job: job?.id,
            blindReview: blind,
          })}
        >
          Clear filters
        </Link>
      </div>
      {active.length > 0 && (
        <div aria-label="Active filters">
          <TextTags values={active} />
        </div>
      )}
    </Form>
  );
}

export function Dossier({
  candidate,
  job,
  returnUrl,
}: {
  candidate: Candidate;
  job?: JobPosting;
  returnUrl: string;
}) {
  const operation = useOperation();
  const [available, setAvailable] = useState(true);
  const exceptions = job ? preferenceExceptions(job, candidate) : [];
  if (!available)
    return (
      <Alert variant="warning">
        {operation.message?.text ?? "This candidate is no longer available."}{" "}
        <Link prefetch={false} href={returnUrl} className={linkStyle}>
          Return to results
        </Link>
      </Alert>
    );
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="break-words text-lg">{candidateName(candidate)}</h2>
          <p className={`text-sm ${muted}`}>
            {roleLabel(candidate.targetRole)} ·{" "}
            {candidate.blindReview ? "Blind review" : "Named review"}
          </p>
        </div>
        <Link
          prefetch={false}
          href={returnUrl}
          className={`text-sm ${linkStyle}`}
        >
          Back to results
        </Link>
      </div>
      {candidate.canViewContact &&
        !candidate.blindReview &&
        candidate.email && (
          <p className="break-all text-sm">
            Contact ·{" "}
            <a className={linkStyle} href={`mailto:${candidate.email}`}>
              {candidate.email}
            </a>
          </p>
        )}
      <div className="dossier-metrics grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <p className={muted}>Developer Score</p>
          <strong>{scoreLabel(candidate.overallScore)}</strong>
        </div>
        <div>
          <p className={muted}>Readiness</p>
          <strong>{candidate.readiness ?? "Unavailable"}</strong>
          <AssessmentContext candidate={candidate} />
        </div>
        <div>
          <p className={muted}>Data Trust</p>
          <strong>
            {candidate.dataTrustScore === null
              ? "—"
              : percent(candidate.dataTrustScore)}
          </strong>
        </div>
        <div>
          <p className={muted}>Assessed</p>
          <strong className="text-xs">
            {candidate.scoredAt ? (
              <time dateTime={candidate.scoredAt}>
                {reportDate(candidate.scoredAt)}
              </time>
            ) : (
              "No assessment"
            )}
          </strong>
        </div>
      </div>
      <div className="space-y-2 rounded-lg bg-surface-muted p-3 text-sm">
        <h3 className="font-semibold">Evidence coverage</h3>
        {candidate.scoringRevision?.scoringVersion === 3 && (
          <p>
            Only directly attributed observations count. Manual totals and URL
            checks are excluded. Missing optional evidence earns no points.
            Missing required or unavailable weighted evidence prevents a total.
          </p>
        )}
        <p className={muted}>
          {candidate.assessmentWithheldReason}
          {candidate.isInsufficientData &&
            " This assessment has insufficient data."}
          {!candidate.evidenceAvailable &&
            " No observed evidence is available."}
        </p>
        <EvidenceTrustBadges trust={candidate.evidenceTrust} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 text-xs font-semibold">
            Repository skill evidence
          </h3>
          <TextTags
            values={candidate.topSkills}
            empty="No skill evidence recorded."
          />
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold">
            Verified account ownership
          </h3>
          {candidate.verifiedPlatforms.length ? (
            <VerifiedOwnership platforms={candidate.verifiedPlatforms} />
          ) : (
            <p className={`text-xs ${muted}`}>
              No verified ownership recorded.
            </p>
          )}
        </div>
        {job?.requiredSkills.length ? (
          <>
            <div>
              <h3 className="mb-1 text-xs font-semibold">Matched job skills</h3>
              <TextTags values={candidate.skillOverlap.matched} />
            </div>
            <div>
              <h3 className="mb-1 text-xs font-semibold">
                Skills unconfirmed by the evidence
              </h3>
              <TextTags values={candidate.skillOverlap.missing} />
            </div>
          </>
        ) : null}
      </div>
      {job?.status === "open" && (
        <div className="flex flex-wrap items-center gap-2">
          {exceptions.length > 0 && (
            <p className="w-full text-sm">
              Outside listing preferences for {exceptions.join(" and ")}.
              Shortlisting records this override.
            </p>
          )}
          <Button
            type="button"
            size="sm"
            loading={operation.busy}
            onClick={async () => {
              const result = await operation.execute(
                () =>
                  shortlist(job.id, {
                    ...(exceptions.length > 0 && {
                      overridePreferences: true,
                    }),
                    candidateProfileId: candidate.candidateProfileId,
                    blindReview: candidate.blindReview,
                  }),
                () => "Candidate is on the shortlist.",
              );
              if (
                result &&
                "error" in result &&
                [401, 403, 404].includes(result.status)
              )
                setAvailable(false);
            }}
          >
            {exceptions.length
              ? "Override and shortlist"
              : "Shortlist candidate"}
          </Button>
          <Link
            prefetch={false}
            href={workspaceUrl({
              tab: "pipeline",
              job: job.id,
              blindReview: candidate.blindReview,
            })}
            className={`text-sm ${linkStyle}`}
          >
            View pipeline
          </Link>
        </div>
      )}
      <details className="space-y-3 rounded-lg border border-line bg-surface-muted px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">
          Component scores
        </summary>
        {candidate.components.length ? (
          <Table label="Candidate component scores">
            <thead className="bg-surface-muted">
              <tr>
                <th scope="col" className={tableHeader}>
                  Component
                </th>
                <th scope="col" className={tableHeader}>
                  Score and evidence
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {candidate.components.map((entry) => (
                <tr key={entry.key}>
                  <th scope="row" className={`${cell} text-left`}>
                    {componentLabel(entry.key)}
                    {entry.isRequired && (
                      <div className={`text-xs font-normal ${muted}`}>
                        Required
                      </div>
                    )}
                  </th>
                  <td className={cell}>
                    <ComponentValue entry={entry} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className={`text-sm ${muted}`}>No component scores recorded.</p>
        )}
      </details>
      <ActionMessage message={operation.message} />
    </Panel>
  );
}

export function ComparisonView({ result }: { result: Comparison }) {
  const { candidates, comparableScores, summary, role } = result;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const keys = [
    ...new Set(
      candidates.flatMap(({ components }) => components.map(({ key }) => key)),
    ),
  ];
  return (
    <section className="min-w-0 space-y-3 border-y border-line py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg" tabIndex={-1} ref={heading}>
          Comparison · {roleLabel(role)}
        </h2>
        <Badge variant={comparableScores ? "success" : "warning"}>
          {comparableScores
            ? "Compatible scores"
            : "Too few usable overall scores"}
        </Badge>
      </div>
      <p className={`text-sm ${muted}`}>
        {comparableScores
          ? "Overall scores shown use a compatible scoring policy."
          : "Read available evidence for each candidate. There are too few usable overall scores for an overall comparison."}
      </p>
      <p
        className={`text-xs ${muted} ${candidates.length === 2 ? "sm:hidden" : ""}`}
      >
        Scroll sideways or focus the table and use the arrow keys to see all
        candidates.
      </p>
      <Table
        label="Side-by-side candidate comparison"
        className={
          candidates.length === 2
            ? "min-w-96 table-fixed [&_th]:whitespace-normal [&_td]:px-1.5 [&_th]:px-1.5 sm:[&_td]:px-3 sm:[&_th]:px-3"
            : undefined
        }
      >
        <thead className="bg-surface-muted">
          <tr>
            <th className={tableHeader} scope="col">
              Assessment
            </th>
            {candidates.map((candidate, i) => (
              <th
                className={`${tableHeader} ${candidates.length > 2 ? "min-w-28" : "break-words"}`}
                key={candidate.candidateProfileId}
                scope="col"
              >
                <span>Candidate {i + 1}</span>
                {!result.blindReview && (
                  <div className={`font-normal ${muted}`}>
                    {candidateName(candidate)}
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          <tr>
            <th scope="row" className={`${cell} break-words text-left`}>
              Developer Score
            </th>
            {candidates.map((item) => (
              <td
                className={`${cell} break-words`}
                key={item.candidateProfileId}
              >
                <ReviewScore value={item.overallScore} />
                <div className={`text-xs ${muted}`}>
                  {item.readiness ?? "Readiness unavailable"}
                  <AssessmentContext candidate={item} />
                </div>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${cell} break-words text-left`}>
              Data Trust
            </th>
            {candidates.map((item) => (
              <td
                className={`${cell} break-words`}
                key={item.candidateProfileId}
              >
                {item.dataTrustScore === null
                  ? "—"
                  : percent(item.dataTrustScore)}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${cell} break-words text-left`}>
              Scoring revision
            </th>
            {candidates.map((item) => (
              <td
                className={`${cell} break-words`}
                key={item.candidateProfileId}
              >
                {item.scoringRevision
                  ? `Formula ${item.scoringRevision.scoringVersion} · Rule ${item.scoringRevision.scoringRuleVersion}`
                  : "Unavailable"}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${cell} break-words text-left`}>
              Skill evidence
            </th>
            {candidates.map((item) => (
              <td
                className={`${cell} break-words`}
                key={item.candidateProfileId}
              >
                <TextTags values={item.topSkills} />
                {item.skillOverlap.matched.length > 0 && (
                  <p className={`mt-1 text-xs ${muted}`}>
                    Matched · {item.skillOverlap.matched.join(", ")}
                  </p>
                )}
                {item.skillOverlap.missing.length > 0 && (
                  <p className={`mt-1 text-xs ${muted}`}>
                    Unconfirmed · {item.skillOverlap.missing.join(", ")}
                  </p>
                )}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${cell} break-words text-left`}>
              Verified ownership
            </th>
            {candidates.map((item) => (
              <td
                className={`${cell} break-words`}
                key={item.candidateProfileId}
              >
                <TextTags values={verifiedLabels(item.verifiedPlatforms)} />
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${cell} break-words text-left`}>
              Verified deployments
            </th>
            {candidates.map((item) => (
              <td
                className={`${cell} break-words`}
                key={item.candidateProfileId}
              >
                {item.deploymentsVerified ?? "—"}
              </td>
            ))}
          </tr>
          {keys.map((key) => (
            <tr key={key}>
              <th scope="row" className={`${cell} break-words text-left`}>
                {componentLabel(key)}
              </th>
              {candidates.map((item) => (
                <td
                  className={`${cell} break-words`}
                  key={item.candidateProfileId}
                >
                  <ComponentValue
                    entry={item.components.find((entry) => entry.key === key)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
      {summary.highlights.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-semibold">
            {summary.source === "openai"
              ? "AI-selected evidence highlights"
              : "Rules-based evidence highlights"}
          </h3>
          <p className={`text-xs ${muted}`}>
            Advisory summary of the stored evidence.
          </p>
          <ul className="list-disc space-y-1 pl-4 text-sm">
            {summary.highlights.map((highlight, i) => (
              <li key={i} className="break-words">
                {highlight}
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

export function DiscoveryView({
  job,
  blind,
  filters,
  items,
  meta,
  detail,
  detailError,
  filterError,
}: {
  job?: JobPosting;
  blind: boolean;
  filters: Query;
  items: Candidate[];
  meta: PaginationMeta;
  detail?: Candidate;
  detailError?: string;
  filterError?: string;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<Comparison>();
  const operation = useOperation({ inline: true });
  const query = {
    tab: "discovery",
    job: job?.id,
    ...filters,
    blindReview: blind,
  };
  const returnUrl = workspaceUrl({ ...query, page: meta.page });
  return (
    <div className="space-y-4">
      {detail && (
        <Dossier
          key={detail.candidateProfileId}
          candidate={detail}
          job={job}
          returnUrl={returnUrl}
        />
      )}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {job && <h2 className="break-words text-lg">{job.title}</h2>}
            <p className={`text-xs ${muted}`}>
              {job
                ? `${roleLabel(job.targetRole)} · Listing criteria`
                : "Candidate search"}
            </p>
          </div>
          <Badge variant={blind ? "info" : "default"}>
            {blind ? "Blind review" : "Named review"}
          </Badge>
        </div>
        {job?.blindReview && (
          <p className={`text-xs ${muted}`}>This job requires blind review.</p>
        )}
        {job && (
          <Link
            prefetch={false}
            href={workspaceUrl({ tab: "discovery" })}
            className={`text-sm ${linkStyle}`}
          >
            Search without job filters
          </Link>
        )}
        <DiscoveryFilters filters={filters} job={job} blind={blind} />
        {filterError && <Alert variant="error">{filterError}</Alert>}
      </Panel>
      {!filterError && (
        <>
          {detailError && (
            <Alert variant="warning">
              {detailError}{" "}
              <Link prefetch={false} href={returnUrl} className={linkStyle}>
                Return to results
              </Link>
            </Alert>
          )}
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {meta.total} matching{" "}
                {meta.total === 1 ? "candidate" : "candidates"}
              </h2>
              {!filterError && (
                <a
                  className={`text-sm ${linkStyle}`}
                  href={downloadUrl(
                    "candidates",
                    discoveryParams(
                      { ...filters, blindReview: blind },
                      job?.id,
                    ),
                  )}
                >
                  Export CSV <span className={muted}>(up to 500)</span>
                </a>
              )}
            </div>
            {!!job && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
                <Button
                  size="sm"
                  type="button"
                  loading={operation.busy}
                  disabled={selected.length < 2}
                  onClick={() => {
                    setResult(undefined);
                    const parsed = CompareCandidatesSchema.safeParse({
                      jobId: job.id,
                      candidateIds: selected,
                      blindReview: blind,
                    });
                    if (!parsed.success)
                      return operation.setMessage({
                        error: true,
                        text: "Select two to five candidates in this job.",
                      });
                    void operation.execute(
                      () => compare(parsed.data),
                      (data) => setResult(data),
                    );
                  }}
                >
                  Compare selected
                </Button>
                <span className={`text-xs ${muted}`} role="status">
                  {selected.length} selected · Choose 2 to 5 on this page
                </span>
              </div>
            )}
            <ActionMessage message={operation.message} />
            {result && <ComparisonView result={result} />}
            {items.length ? (
              <ul
                className="divide-y divide-line"
                aria-label="Matching candidates"
              >
                {items.map((item) => {
                  const id = item.candidateProfileId;
                  const name = candidateName(item);
                  const checked = selected.includes(id);
                  return (
                    <li key={id} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="break-words font-semibold">
                            <Link
                              prefetch={false}
                              className={linkStyle}
                              href={workspaceUrl({
                                ...query,
                                page: meta.page,
                                candidate: id,
                              })}
                            >
                              {name}
                            </Link>
                          </h3>
                          <p className={`text-sm ${muted}`}>
                            {roleLabel(item.targetRole)}
                            {item.scoredAt && (
                              <>
                                {" "}
                                · Assessed{" "}
                                <time dateTime={item.scoredAt}>
                                  {reportDate(item.scoredAt)}
                                </time>
                              </>
                            )}
                          </p>
                        </div>
                        {job && (
                          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm">
                            <input
                              type="checkbox"
                              className="size-4 accent-accent"
                              aria-label={`Select ${name} for comparison`}
                              checked={checked}
                              disabled={
                                operation.busy ||
                                (selected.length >= 5 && !checked)
                              }
                              onChange={(event) => {
                                setSelected(
                                  event.target.checked
                                    ? [...selected, id]
                                    : selected.filter((value) => value !== id),
                                );
                                setResult(undefined);
                                operation.setMessage(undefined);
                              }}
                            />
                            Compare
                          </label>
                        )}
                      </div>
                      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-surface-muted p-3 text-sm sm:grid-cols-4">
                        <div>
                          <dt className={muted}>Developer Score</dt>
                          <dd>
                            <ReviewScore value={item.overallScore} />
                          </dd>
                        </div>
                        <div>
                          <dt className={muted}>Readiness</dt>
                          <dd>
                            {item.readiness ?? "Unavailable"}
                            <AssessmentContext candidate={item} />
                          </dd>
                        </div>
                        <div>
                          <dt className={muted}>Data Trust</dt>
                          <dd>
                            {item.dataTrustScore === null
                              ? "—"
                              : percent(item.dataTrustScore)}
                          </dd>
                        </div>
                      </dl>
                      {item.assessmentWithheldReason && (
                        <p className={muted}>{item.assessmentWithheldReason}</p>
                      )}
                      <EvidenceTrustBadges trust={item.evidenceTrust} />
                      <details className="rounded-lg border border-line px-3">
                        <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
                          Evidence and match details
                        </summary>
                        <div className="space-y-2 pb-3">
                          <CandidateMatchSummary candidate={item} />
                          {item.verifiedPlatforms.length > 0 && (
                            <div className="space-y-1">
                              <p className={`text-xs ${muted}`}>
                                Verified account ownership
                              </p>
                              <VerifiedOwnership
                                platforms={item.verifiedPlatforms}
                              />
                            </div>
                          )}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                title="No matching candidates"
                description={
                  meta.total
                    ? "No candidates on this page."
                    : "Change the filters to broaden this view."
                }
              />
            )}
            <Pagination meta={meta} query={query} />
          </Panel>
        </>
      )}
    </div>
  );
}
