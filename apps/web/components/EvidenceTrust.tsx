import {
  EVIDENCE_LABELS,
  PLATFORM_METADATA,
  type AssessmentEvidenceTrust,
  type EvidenceLabel,
  type Platform,
} from "@devrank/contracts";
import { Badge } from "./ui";

export function EvidenceBadge({ label }: { label: EvidenceLabel }) {
  return (
    <Badge
      variant={
        label === "verified"
          ? "success"
          : label === "stale"
            ? "warning"
            : "default"
      }
      title={
        label === "stale"
          ? "An observation is older than its collection cache lifetime."
          : undefined
      }
    >
      {EVIDENCE_LABELS[label]}
    </Badge>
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
