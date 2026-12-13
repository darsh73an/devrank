import Link from "next/link";
import { redirect } from "next/navigation";
import { PublicNav } from "../../../components/nav/PublicNav";
import { Alert } from "../../../components/ui";
import { getAccount, workspacePath } from "../../../lib/session";

export default async function WorkspacePage() {
  const account = await getAccount();
  const destination = workspacePath(account);
  if (destination !== "/workspace") redirect(destination);
  const canReview = account.role === "admin" && account.onboardingComplete;
  return (
    <>
      <PublicNav signedIn admin={canReview} />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-2xl space-y-4 px-4 py-8"
      >
        <header className="page-heading">
          <h1>{canReview ? "Admin workspace" : "Workspace access"}</h1>
        </header>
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
      </main>
    </>
  );
}
