import Link from "next/link";
import { redirect } from "next/navigation";
import { PublicNav } from "../../../components/nav/PublicNav";
import { PageMain, PageHeader } from "../../../components/ui/PageLayout";
import { Alert } from "../../../components/ui";
import { getAccount, workspacePath } from "../../../lib/session";

export default async function WorkspacePage() {
  const account = await getAccount();
  const destination = workspacePath(account);
  if (destination !== "/workspace") redirect(destination);
  const canReview = account.role === "admin" && account.onboardingComplete;
  return (
    <>
      {account.role !== "admin" && <PublicNav signedIn />}
      <PageMain className="space-y-4">
        <PageHeader
          title={canReview ? "Admin workspace" : "Workspace access"}
        />
        {canReview && (
          <Link href="/workspace/support" className="action action-secondary">
            Support Tickets
          </Link>
        )}
        {canReview ? (
          <Link
            className="action action-primary"
            href="/workspace/applications"
          >
            Recruiter Applications
          </Link>
        ) : (
          <Alert variant="warning">
            Your workspace is unavailable. Contact the account administrator for
            help.
          </Alert>
        )}
      </PageMain>
    </>
  );
}
