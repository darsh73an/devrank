import Link from "../../../../components/nav/GuardedLink";
import type { ReactNode } from "react";
import {
  DEVELOPER_ROLE_METADATA,
  PLATFORM_METADATA,
  type DeveloperRole,
  type PaginationMeta,
  type Platform,
} from "@devrank/contracts";
import { Alert, Badge, Card, CardContent } from "../../../../components/ui";
import {
  linkStyle,
  muted,
  percent,
  reportDate,
  scoreText,
} from "../../candidate/dashboard/score-format";
import { type Query, workspaceUrl } from "./queries";

export { linkStyle, muted, percent, reportDate, scoreText };
export const input = "form-control";
export const tableHeader =
  "px-3 py-2 text-left text-xs font-semibold text-foreground-muted";
export const cell = "px-3 py-2.5 align-top text-sm";
export const roleLabel = (role: DeveloperRole | null) =>
  role ? DEVELOPER_ROLE_METADATA[role].shortLabel : "—";
export const scoreLabel = (score: number | null) =>
  score === null ? "—" : scoreText(score);
export const componentLabels: Record<string, string> = {
  codingProfile: "Coding profile",
  projectDepth: "Project depth",
  githubActivity: "GitHub activity",
  frameworkRepos: "Framework repositories",
  deployedProjects: "Live projects",
  apiProjects: "API projects",
  databaseEvidence: "Database evidence",
  testingAndDocker: "Testing, CI and Docker",
};
export const componentLabel = (key: string) =>
  Object.hasOwn(componentLabels, key) ? componentLabels[key] : key;

export function Panel({ children }: { children: ReactNode }) {
  return (
    <Card as="section" className="min-w-0">
      <CardContent className="space-y-3 p-4 sm:p-5">{children}</CardContent>
    </Card>
  );
}
export function Field({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <label className="grid content-start gap-1 text-xs font-medium">
      {name}
      {children}
    </label>
  );
}
export function ActionMessage({
  message,
}: {
  message?: { error: boolean; text: string };
}) {
  if (!message) return null;
  return message.error ? (
    <Alert variant="error">{message.text}</Alert>
  ) : (
    <p
      role="status"
      className="rounded-lg border border-positive-line bg-positive-subtle px-3 py-2 text-sm text-positive"
    >
      {message.text}
    </p>
  );
}
export function Table({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="workspace-table"
    >
      <table className={`w-full border-collapse ${className ?? ""}`}>
        {children}
      </table>
    </div>
  );
}
export function Pagination({
  meta,
  query,
}: {
  meta: PaginationMeta;
  query: Query;
}) {
  if (meta.totalPages <= 1 && meta.page === 1) return null;
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center gap-3 text-sm"
    >
      {meta.page > 1 && (
        <Link
          prefetch={false}
          className={linkStyle}
          href={workspaceUrl({ ...query, page: meta.page - 1 })}
        >
          Previous
        </Link>
      )}
      <span className={muted}>
        Page {meta.page}
        {meta.totalPages > 0 && ` of ${meta.totalPages}`}
      </span>
      {meta.page < meta.totalPages && meta.page < 10000 && (
        <Link
          prefetch={false}
          className={linkStyle}
          href={workspaceUrl({ ...query, page: meta.page + 1 })}
        >
          Next
        </Link>
      )}
    </nav>
  );
}
export function TextTags({
  values,
  empty = "—",
}: {
  values: string[];
  empty?: string;
}) {
  if (!values.length) return <span className={muted}>{empty}</span>;
  return (
    <ul className="flex flex-wrap gap-1">
      {values.map((value, i) => (
        <li key={`${value}-${i}`}>
          <Badge className="break-all">{value}</Badge>
        </li>
      ))}
    </ul>
  );
}
export function verifiedLabels(values: Platform[]) {
  return values.map((value) => PLATFORM_METADATA[value].displayName);
}

export function ComponentValue({
  entry,
}: {
  entry?: {
    rawScore: number | null;
    weightedScore?: number | null;
    effectiveWeight?: number;
    status: "missing" | "unavailable" | "observed";
    isLowerBound: boolean;
  };
}) {
  if (!entry) return <span className={muted}>No observation</span>;
  const { status, rawScore, isLowerBound } = entry;
  return (
    <>
      <span className="font-medium tabular-nums">
        {rawScore === null
          ? "—"
          : `${isLowerBound ? "≥ " : ""}${scoreLabel(rawScore)} / 100`}
      </span>
      <div className={`text-xs ${muted}`}>
        {status === "missing"
          ? "Missing"
          : status === "unavailable"
            ? "Unavailable"
            : isLowerBound
              ? "Lower bound"
              : rawScore === 0
                ? "Observed zero"
                : "Observed"}
        {entry.effectiveWeight !== undefined &&
          ` · ${percent(entry.effectiveWeight)} weight`}
        {entry.weightedScore != null &&
          ` · ${scoreText(entry.weightedScore)} points`}
      </div>
    </>
  );
}

export function candidateName(candidate: {
  name: string | null;
  candidateProfileId: string;
  blindReview: boolean;
}) {
  return candidate.blindReview
    ? `Candidate ${candidate.candidateProfileId.slice(-6)}`
    : (candidate.name ?? "Unnamed candidate");
}
