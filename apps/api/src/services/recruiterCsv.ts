import {
  EVIDENCE_LABELS,
  type AssessmentEvidenceTrust,
  type Platform,
} from "@devrank/contracts";

export const evidenceCsvHeaders = [
  "assessmentWithheldReason",
  "evidenceProvenance",
  "evidenceFreshness",
  "evidenceAvailability",
  "verifiedOwnershipPlatforms",
  "deploymentReachability",
];

export function evidenceCsvCells(item: {
  assessmentWithheldReason?: string | null;
  evidenceTrust?: AssessmentEvidenceTrust;
  verifiedPlatforms?: Platform[];
}) {
  const { evidenceTrust, verifiedPlatforms } = item;
  return [
    item.assessmentWithheldReason,
    evidenceTrust?.provenance
      .map((source) => EVIDENCE_LABELS[source])
      .join(", "),
    evidenceTrust?.hasStaleEvidence
      ? EVIDENCE_LABELS.stale
      : (evidenceTrust?.freshness ?? ""),
    evidenceTrust?.hasUnavailableEvidence ? EVIDENCE_LABELS.unavailable : "",
    verifiedPlatforms?.join(", "),
    evidenceTrust?.hasVerifiedDeploymentReachability
      ? EVIDENCE_LABELS.verified
      : "",
  ];
}

function csvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  const safe = /^(?:[\s\u200b-\u200f\ufeff]*[=+\-@＝＋－＠]|[\t\r\n])/u.test(
    text,
  )
    ? "'" + text
    : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function serializeCsv(rows: readonly (readonly unknown[])[]) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
