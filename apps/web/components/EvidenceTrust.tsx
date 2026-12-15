"use client";

import {
  EVIDENCE_LABELS,
  PLATFORM_METADATA,
  type AssessmentEvidenceTrust,
  type EvidenceLabel,
  type EvidenceStaleWarning,
  type Platform,
} from "@devrank/contracts";
import { StatusBadge } from "./ui/StatusBadge";
import { Tooltip } from "./ui/Tooltip";
import { Badge } from "./ui";

export function EvidenceBadge({ label }: { label: EvidenceLabel }) {
  const descriptions = {
    verified: "DevRank checked the indicated evidence.",
    fetched: "DevRank collected this information from its source.",
    self_reported: "The candidate supplied this information.",
    stale:
      "This evidence is older than the freshness threshold for its source.",
    unavailable: "This evidence was unavailable for the assessment.",
  };
  return (
    <Tooltip text={descriptions[label]}>
      <span>
        {label === "verified" ? (
          <StatusBadge status={label} label={EVIDENCE_LABELS[label]} />
        ) : (
          <Badge variant={label === "stale" ? "warning" : "default"}>
            {EVIDENCE_LABELS[label]}
          </Badge>
        )}
      </span>
    </Tooltip>
  );
}

function warningSubject(warning: EvidenceStaleWarning) {
  switch (warning.kind) {
    case "platform":
      return `${PLATFORM_METADATA[warning.platform].displayName} evidence`;
    case "repository":
      return "Some repository evidence";
    case "deployment":
      return "A deployment check";
  }
}

export function EvidenceAgeWarning({
  warning,
  subject = "This evidence",
}: {
  warning?: EvidenceStaleWarning;
  subject?: string;
}) {
  if (!warning) return null;
  return (
    <span className="break-normal text-xs text-caution">
      {subject} is older than {warning.thresholdDays} days.
    </span>
  );
}

export function EvidenceTrustBadges({
  trust,
}: {
  trust?: AssessmentEvidenceTrust;
}) {
  if (!trust) return null;
  return (
    <div
      aria-label="Evidence labels"
      role="group"
      className="flex flex-wrap items-center gap-1.5"
    >
      {trust.provenance.map((source) => (
        <EvidenceBadge key={source} label={source} />
      ))}
      {trust.hasStaleEvidence && <EvidenceBadge label="stale" />}
      {trust.hasUnavailableEvidence && <EvidenceBadge label="unavailable" />}
      {trust.hasVerifiedDeploymentReachability && (
        <span className="inline-flex flex-wrap items-center gap-1 text-xs">
          Deployment reachability <EvidenceBadge label="verified" />
        </span>
      )}
      {!!trust.staleWarnings?.length && (
        <ul className="w-full space-y-0.5">
          {trust.staleWarnings.map((warning) => {
            const subject = warningSubject(warning);
            return (
              <li key={subject}>
                <EvidenceAgeWarning warning={warning} subject={subject} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function VerifiedOwnership({ platforms }: { platforms: Platform[] }) {
  if (!platforms.length) return null;
  return (
    <div
      aria-label="Account ownership at assessment time"
      role="group"
      className="flex flex-wrap items-center gap-1.5 text-xs"
    >
      <span>
        {platforms
          .map((platform) => PLATFORM_METADATA[platform].displayName)
          .join(", ")}
      </span>{" "}
      <EvidenceBadge label="verified" />
    </div>
  );
}
