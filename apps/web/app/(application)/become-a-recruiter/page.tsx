import { StatusBadge } from "../../../components/ui/StatusBadge";
import Link from "../../../components/nav/GuardedLink";
import { PublicFooter } from "../../../components/nav/PublicFooter";
import { PageHeader } from "../../../components/ui/PageLayout";
import { redirect } from "next/navigation";
import {
  ApiSuccessResponseSchema,
  ApplicationSummarySchema,
} from "@devrank/contracts";
import { PublicNav } from "../../../components/nav/PublicNav";
import { Alert } from "../../../components/ui";
import {
  signInPath,
  getSessionToken,
  workspacePath,
} from "../../../lib/session";
import { ApiClientError, fetchMe, requestApi } from "../../../lib/api";
import { ApplicationForm } from "./ApplicationForm";
import { AcceptForm, CancelApplication } from "./AcceptForm";
export const dynamic = "force-dynamic";
export const metadata = { title: "Become a Recruiter" };
export default async function ApplicationPage() {
  let content;
  try {
    content = await applicationContent();
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    if (error.status === 401) redirect(signInPath(path));
    content = (
      <Alert variant="error">
        {error.status === 403
          ? "Your account does not have access to this application."
          : "We couldn’t load your recruiter application. Refresh this page to try again."}
      </Alert>
    );
  }
  return (
    <>
      <PublicNav signedIn />
      <main
        id="main-content"
        tabIndex={-1}
        className="site-container max-w-3xl space-y-5 py-7 sm:py-10"
      >
        <PageHeader
          title="Recruiter access"
          description="Recruiting tools let you create jobs, review candidates who opt in and track interviews. An administrator reviews each application."
        />
        {content}
      </main>
      <PublicFooter />
    </>
  );
}

const path = "/become-a-recruiter";

async function applicationContent() {
  const token = await getSessionToken(path);
  const user = await fetchMe(token);
  if (user.role === "admin") redirect(workspacePath(user));
  const application = await requestApi(
    "/api/v1/recruiter-applications/me",
    token,
    ApiSuccessResponseSchema(ApplicationSummarySchema.nullable()),
  );
  if (user.role === "recruiter" && !application) redirect(workspacePath(user));
  return (
    <>
      {application && (
        <section
          className="ui-card space-y-2 p-4 [overflow-wrap:anywhere] sm:p-5"
          role="status"
        >
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge
              status={application.cancelled ? "Cancelled" : application.status}
            />
            <span className="min-w-0">{application.companyName}</span>
          </span>
          <h2 className="text-xl">
            {application.cancelled
              ? "Application cancelled"
              : application.status === "Pending"
                ? "Application received"
                : `Application ${application.status.toLowerCase()}`}
          </h2>
          <p className="text-sm text-foreground-muted">
            {user.role === "recruiter"
              ? "Your recruiter workspace is active."
              : application.status === "Approved"
                ? application.invitationState === "expired" ||
                  application.invitationState === "revoked"
                  ? "Invitation " +
                    application.invitationState +
                    ". Contact support for administrator reissue or cancel and apply again."
                  : "Use the invitation shared by your administrator to finish setting up your workspace."
                : application.status === "Pending"
                  ? "Your application is awaiting review. You can return here to check its status."
                  : "You may submit a new application with updated information."}
          </p>
          {user.role === "candidate" &&
            application.email !== user.email &&
            application.status !== "Rejected" && (
              <Alert variant="warning">
                Your verified email has changed. Cancel this application and
                apply again with the current address.
              </Alert>
            )}
          {(application.invitationState === "expired" ||
            application.invitationState === "revoked") && (
            <Link href="/contact" className="underline">
              Contact support about reissue
            </Link>
          )}
          <p className="text-sm text-foreground-muted">
            Submitted{" "}
            <time dateTime={application.createdAt}>
              {new Date(application.createdAt).toLocaleDateString()}
            </time>
          </p>
        </section>
      )}
      {user.role === "recruiter" ? (
        <Link className="action action-primary" href="/recruiter/dashboard">
          Open recruiter workspace
        </Link>
      ) : !user.email ? (
        <Alert variant="warning">
          Verify your primary account email before applying or accepting an
          invitation.{" "}
          <Link className="underline" href="/settings/security">
            Manage account email
          </Link>
        </Alert>
      ) : (
        <>
          {application && application.status !== "Rejected" && (
            <CancelApplication id={application.id} />
          )}
          {application?.cancelled && (
            <Alert variant="warning">
              Cancellation or an email change invalidates previous invitations.
              Submit a new application with your verified email.
            </Alert>
          )}
          {(!application ||
            application.email === user.email ||
            application.status === "Rejected") &&
            application?.invitationState !== "expired" &&
            application?.invitationState !== "revoked" && (
              <AcceptForm approved={application?.status === "Approved"} />
            )}
          {(!application || application.status === "Rejected") && (
            <ApplicationForm
              key={user.id}
              email={user.email}
              userId={user.id}
              name={user.name}
            />
          )}
        </>
      )}
    </>
  );
}
