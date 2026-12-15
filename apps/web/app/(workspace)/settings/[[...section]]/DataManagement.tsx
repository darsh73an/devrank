"use client";

import Link from "../../../../components/nav/GuardedLink";
import { Alert, Button } from "../../../../components/ui";
import { personalDataFilename } from "../../../../lib/account-settings";
import { useOperation } from "../../../../lib/use-operation";
import { SettingsCard } from "./SettingsCard";

export function DataManagement({ hasResume }: { hasResume: boolean }) {
  const operation = useOperation();

  async function exportData() {
    const response = await fetch("/settings/export", {
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok)
      return { error: await response.text(), status: response.status };
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = personalDataFilename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { data: true };
  }

  return (
    <>
      <SettingsCard title="Download personal data">
        <p className="text-sm text-foreground-muted">
          Your JSON download includes your account details, saved notification
          preferences, and the information tied to your role. This can include
          profile and consent records, linked platforms, assessment summaries,
          recruiter applications, job postings, and your support submissions.
        </p>
        <p className="text-sm text-foreground-muted">
          DevRank stores profile details you enter and assessment data collected
          with your consent. Clerk manages sign-in information. Theme
          preferences are stored in this browser.
        </p>
        {operation.message?.error && (
          <Alert variant="error">{operation.message.text}</Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            loading={operation.busy}
            onClick={() =>
              void operation.execute(
                exportData,
                () => "Personal data download started.",
              )
            }
          >
            Download JSON
          </Button>
          {hasResume && (
            <a
              className="action action-secondary min-h-9 text-sm"
              href="/candidate/onboarding/resume"
            >
              Download resume PDF
            </a>
          )}
        </div>
      </SettingsCard>
      <SettingsCard title="Account deletion and privacy requests">
        <p className="text-sm text-foreground-muted">
          Support reviews account deletion requests and follows up through your
          ticket. Submitting a request starts a review.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/contact?topic=account-deletion#support-request"
            className="action action-secondary min-h-9 text-sm"
          >
            Request account deletion
          </Link>
          <Link
            href="/contact?topic=privacy#support-request"
            className="action action-secondary min-h-9 text-sm"
          >
            Contact privacy support
          </Link>
        </div>
      </SettingsCard>
    </>
  );
}
