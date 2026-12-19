"use client";
import { CONSENT_POLICY_VERSION, PLATFORM_METADATA } from "@devrank/contracts";
import { notify } from "../../../../components/ui/Toast";
import { ConfirmAction } from "../../../../components/ui/ConfirmAction";

import Link from "../../../../components/nav/GuardedLink";
import { useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
} from "../../../../components/ui";
import { saveConsents } from "../onboarding/actions";
import { useOperation } from "../../../../lib/use-operation";
import { createScorecardLink, deleteScorecardLink } from "./actions";
import { ScoreSummary } from "./ScoreSummary";
import type { Report, ShareStatus } from "./data";
import { linkStyle, muted, reportDate } from "./score-format";

export function ShareControls({
  scoreId,
  supportedScore,
  assessmentWithheldReason,
  allowed,
  initialStatus,
  settings = false,
}: {
  scoreId?: string;
  supportedScore?: Report["supportedScore"];
  assessmentWithheldReason?: string | null;
  settings?: boolean;
  allowed: boolean;
  initialStatus: ShareStatus;
}) {
  const [permission, setPermission] = useState(allowed);
  const [activeLink, setActiveLink] = useState(initialStatus.activeLink);
  const [url, setUrl] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [expiredSession, setExpiredSession] = useState(false);
  const operation = useOperation();

  useEffect(() => {
    if (!activeLink) return;
    const timer = setTimeout(
      () => {
        setActiveLink(null);
        setUrl("");
        setCopyMessage("");
      },
      Math.max(0, Date.parse(activeLink.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [activeLink]);

  async function changePermission() {
    const result = await operation.execute(
      () =>
        saveConsents({
          consents: [
            {
              purpose: "scorecard_sharing",
              policyVersion: CONSENT_POLICY_VERSION,
              granted: !permission,
            },
          ],
        }),
      (state) => {
        const granted = state.permissions.scorecard_sharing;
        setPermission(granted);
        if (!granted) clearLink();
        return granted
          ? "Scorecard sharing enabled."
          : "Scorecard sharing disabled. Any active link was revoked.";
      },
    );
    setExpiredSession(
      Boolean(result && "error" in result && result.status === 401),
    );
    return result;
  }

  function clearLink() {
    setActiveLink(null);
    setUrl("");
    setCopyMessage("");
  }

  return (
    <Card as="section">
      <CardContent className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Public scorecard · Policy {CONSENT_POLICY_VERSION}
          </h2>
          <Badge variant={activeLink ? "success" : "default"}>
            {activeLink ? "Link active" : "No active link"}
          </Badge>
        </div>
        <p className={`text-sm ${muted}`}>
          Anyone with the link can see the role, assessment date, supported
          score, experimental readiness, Data Trust, evidence freshness,
          verified platform names and component coverage when available. The
          link shows its expiry and can be revoked. Your private exploratory
          result, manual totals, project URLs and detailed report stay private.
          {settings && " Turning off sharing also revokes the active link."}
        </p>
        {!assessmentWithheldReason && supportedScore && (
          <details className="space-y-2 text-sm">
            <summary className="cursor-pointer font-semibold">
              Preview this snapshot for recipients
            </summary>
            {supportedScore.overallScore === null && (
              <p>
                Recipients will see an unavailable score because there is
                insufficient supported evidence. The private score is never
                substituted.
              </p>
            )}
            <ScoreSummary compact score={supportedScore} />
            {!!supportedScore.verifiedOwnershipPlatforms?.length && (
              <p>
                Verified platforms ·{" "}
                {supportedScore.verifiedOwnershipPlatforms
                  .map((platform) => PLATFORM_METADATA[platform].displayName)
                  .join(", ")}
              </p>
            )}
            <p>
              {
                supportedScore.componentBreakdown.filter(
                  (item) => item.isAvailable,
                ).length
              }{" "}
              of {supportedScore.componentBreakdown.length} components observed
            </p>
          </details>
        )}
        {assessmentWithheldReason && (
          <Alert variant="warning">{assessmentWithheldReason}</Alert>
        )}
        {activeLink && (
          <p className={`text-xs ${muted}`}>
            {scoreId &&
              (activeLink.scoreId === scoreId
                ? "Sharing this snapshot. "
                : "Sharing another snapshot. ")}
            Expires{" "}
            <time dateTime={activeLink.expiresAt}>
              {reportDate(activeLink.expiresAt)}
            </time>
            .
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <ConfirmAction
            title="Disable public sharing?"
            consequence={
              permission
                ? "Any active public link will stop working. You can enable sharing again later."
                : undefined
            }
            size="sm"
            type="button"
            disabled={operation.busy || expiredSession}
            variant="ghost"
            run={changePermission}
          >
            {permission ? "Disable public sharing" : "Enable public sharing"}
          </ConfirmAction>
          {permission && scoreId && !assessmentWithheldReason && (
            <ConfirmAction
              title="Replace active link?"
              consequence={
                activeLink
                  ? "The current URL will stop working. Share the new URL with anyone who needs access."
                  : undefined
              }
              size="sm"
              type="button"
              disabled={operation.busy || expiredSession}
              run={async () => {
                const result = await operation.execute(
                  () => createScorecardLink({ scoreId }),
                  (link) => {
                    setActiveLink({ scoreId, expiresAt: link.expiresAt });
                    setUrl(
                      new URL(
                        `/scorecards/${link.token}`,
                        window.location.origin,
                      ).href,
                    );
                    setCopyMessage("");
                    return "Public link created. Copy it to share this snapshot.";
                  },
                );
                setExpiredSession(
                  Boolean(result && "error" in result && result.status === 401),
                );
                return result;
              }}
            >
              {activeLink ? "Replace active link" : "Create link"}
            </ConfirmAction>
          )}
          {settings && permission && (
            <Link
              className="action action-secondary min-h-8 text-sm"
              href="/candidate/dashboard"
            >
              Manage links in evaluations
            </Link>
          )}
          {activeLink && (
            <ConfirmAction
              title="Revoke link?"
              consequence="Anyone using this URL will lose access to the published snapshot."
              size="sm"
              type="button"
              variant="secondary"
              disabled={operation.busy || expiredSession}
              run={async () => {
                const result = await operation.execute(
                  deleteScorecardLink,
                  () => {
                    clearLink();
                    return "Public link revoked.";
                  },
                );
                setExpiredSession(
                  Boolean(result && "error" in result && result.status === 401),
                );
                return result;
              }}
            >
              Revoke link
            </ConfirmAction>
          )}
        </div>
        {operation.message?.error ? (
          <Alert variant="error">
            {operation.message.text}{" "}
            {expiredSession && (
              <Link prefetch={false} className={linkStyle} href="/sign-in">
                Sign in
              </Link>
            )}
          </Alert>
        ) : (
          operation.message && (
            <p role="status" className={`text-sm ${muted}`}>
              {operation.message.text}
            </p>
          )
        )}
        {url && (
          <div className="space-y-2">
            <label className="grid gap-1 text-xs font-medium">
              Share URL
              <input
                readOnly
                value={url}
                onFocus={(event) => event.currentTarget.select()}
                className="form-control"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    setCopyMessage("Link copied.");
                    notify("success", "Link copied.");
                  } catch {
                    setCopyMessage("Select the URL above to copy it.");
                    notify("warning", "Select the URL above to copy it.");
                  }
                }}
              >
                Copy link
              </Button>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className={`text-sm ${linkStyle}`}
              >
                Open scorecard
              </a>
            </div>
            <p role="status" className={`text-xs ${muted}`}>
              {copyMessage}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
