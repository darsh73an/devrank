"use client";

import { ConfirmAction } from "../../../../components/ui/ConfirmAction";
import { removeDeveloperHistory } from "./actions";
import { useRouter } from "next/navigation";
import Link from "../../../../components/nav/GuardedLink";
import { Alert, Button } from "../../../../components/ui";
import { personalDataFilename } from "../../../../lib/account-settings";
import { useOperation } from "../../../../lib/use-operation";
import { SettingsCard } from "./SettingsCard";

export function DataManagement({
  hasResume,
  retainedProfile,
}: {
  hasResume: boolean;
  retainedProfile?: boolean;
}) {
  const router = useRouter();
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
          Developer records include available sharing activity for named
          reviews. Contact and resume events indicate a completed API response.
          Export events mean inclusion in a CSV. These records cannot confirm
          that a person opened or saved the data.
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
      {retainedProfile && (
        <SettingsCard title="Retained developer data">
          <ConfirmAction
            title="Delete developer history?"
            consequence="This permanently deletes your developer profile, assessments, linked platforms, resume and associated shortlist entries. Your recruiter workspace and support tickets remain."
            confirmLabel="Delete history"
            variant="secondary"
            run={() =>
              operation.execute(removeDeveloperHistory, () => {
                router.refresh();
                return "Developer history deleted.";
              })
            }
          >
            Delete developer history
          </ConfirmAction>
        </SettingsCard>
      )}
      <SettingsCard title="Account deletion and privacy requests">
        <p className="text-sm text-foreground-muted">
          Support reviews account deletion requests and follows up through your
          ticket. Submitting a request starts a review. Confirmed account
          deletion removes your profile, owned tickets and replies. Guest
          tickets require separate review. A deletion marker prevents account
          recreation. Previously downloaded copies are outside DevRank’s
          control.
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
