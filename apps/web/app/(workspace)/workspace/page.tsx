import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PublicNav } from "../../../components/nav/PublicNav";
import { PageMain, PageHeader } from "../../../components/ui/PageLayout";
import { Alert, Skeleton } from "../../../components/ui";
import { Icon } from "../../../components/ui/Icon";
import {
  getAccount,
  getSessionToken,
  workspacePath,
} from "../../../lib/session";
import { Operations } from "./Operations";

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ queuePage?: string }>;
}) {
  const account = await getAccount();
  const destination = workspacePath(account);
  if (destination !== "/workspace") redirect(destination);
  const canReview = account.role === "admin" && account.onboardingComplete;
  return (
    <>
      {account.role !== "admin" && <PublicNav signedIn />}
      <PageMain className="space-y-5">
        <PageHeader
          title={canReview ? "Admin workspace" : "Workspace access"}
          description={
            canReview
              ? "Review recruiter access, triage support and monitor evaluation jobs."
              : undefined
          }
        />
        {canReview ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Link
                className="ui-card flex items-start gap-3 p-4 hover:bg-surface-muted"
                href="/workspace/applications"
              >
                <Icon
                  name="briefcase"
                  className="mt-1 shrink-0 text-foreground-muted"
                />
                <div className="space-y-1">
                  <h2 className="font-semibold">Recruiter applications</h2>
                  <p className="text-sm text-foreground-muted">
                    Review applications and manage invitations.
                  </p>
                </div>
                <Icon name="arrow" className="ml-auto mt-1 shrink-0" />
              </Link>
              <Link
                className="ui-card flex items-start gap-3 p-4 hover:bg-surface-muted"
                href="/workspace/support"
              >
                <Icon
                  name="inbox"
                  className="mt-1 shrink-0 text-foreground-muted"
                />
                <div className="space-y-1">
                  <h2 className="font-semibold">Support tickets</h2>
                  <p className="text-sm text-foreground-muted">
                    Read conversations and update ticket status.
                  </p>
                </div>
                <Icon name="arrow" className="ml-auto mt-1 shrink-0" />
              </Link>
            </div>
            <Suspense fallback={<Skeleton className="h-48" />}>
              <Operations
                token={await getSessionToken()}
                requestedPage={(await searchParams).queuePage}
              />
            </Suspense>
          </>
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
