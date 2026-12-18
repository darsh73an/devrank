"use client";
import { CONSENT_POLICY_VERSION } from "@devrank/contracts";

import {
  ConsentPurposeSchema,
  CONSENT_PURPOSE_METADATA,
  type CandidateConsentState,
} from "@devrank/contracts";
import { Badge } from "../../../../components/ui";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";
import type { Operation } from "../../../../lib/use-operation";
import { saveConsents } from "./actions";

export function ConsentControls({
  consents,
  onChange,
  operation,
  settings = false,
}: {
  consents: CandidateConsentState;
  onChange: (state: CandidateConsentState) => void;
  operation: Operation;
  settings?: boolean;
}) {
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {ConsentPurposeSchema.options.map((purpose) => {
        const info = CONSENT_PURPOSE_METADATA[purpose];
        const granted = consents.permissions[purpose];
        const consequences = {
          data_collection:
            "Revoking this permission stops new evaluations and can interrupt an evaluation already in progress. Existing assessment snapshots are retained.",
          recruiter_discovery:
            "Your profile will leave recruiter discovery and eligible recruiters will lose resume access.",
          recruiter_outreach:
            "Recruiters will lose permission to move you to interview or offer in named review.",
          contact_sharing:
            "Recruiters will lose access to your direct contact email.",
          scorecard_sharing:
            "Any active public scorecard link will stop working.",
          resume_sharing:
            "Eligible recruiters will lose download access to your stored resume.",
        };
        if (settings && purpose === "scorecard_sharing") return null;
        return (
          <li
            key={purpose}
            className="grid grid-cols-1 items-center gap-x-4 gap-y-2.5 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-4"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="text-sm font-semibold">
                  {info.label} · Policy {CONSENT_POLICY_VERSION}
                </p>
                <Badge variant={granted ? "success" : "default"}>
                  {granted ? "Granted" : "Off"}
                </Badge>
              </div>
              <p className="text-sm text-foreground-muted">
                {info.description}{" "}
                {info.requiredForEvaluation &&
                  "Required to submit an evaluation."}
              </p>
              {settings && (
                <p className="text-xs text-foreground-muted">
                  {consequences[purpose]}
                </p>
              )}
            </div>
            <ConfirmAction
              title={`Revoke ${info.label}?`}
              consequence={granted ? consequences[purpose] : undefined}
              type="button"
              size="sm"
              className="w-22 justify-self-start"
              variant="secondary"
              disabled={operation.busy}
              aria-label={`${granted ? "Revoke" : "Grant"} ${info.label}`}
              run={() =>
                operation.execute(
                  () =>
                    saveConsents({
                      consents: [
                        {
                          purpose,
                          ...(!granted && {
                            policyVersion: CONSENT_POLICY_VERSION,
                          }),
                          granted: !granted,
                        },
                      ],
                    }),
                  (updated) => {
                    onChange(updated);
                    return `${info.label} ${updated.permissions[purpose] ? "granted" : "revoked"}.`;
                  },
                )
              }
            >
              {granted ? "Revoke" : "Grant"}
            </ConfirmAction>
          </li>
        );
      })}
    </ul>
  );
}
