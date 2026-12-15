import { StatusBadge } from "../../../components/ui/StatusBadge";
import Link from "next/link";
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
import { AcceptForm } from "./AcceptForm";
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
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        <header className="page-heading">
          <h1>Become a Recruiter</h1>
          <p>
            Apply for access to DevRank’s recruiting workspace. An administrator
            reviews each application.
          </p>
        </header>
        {content}
      </main>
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
        <section className="ui-card p-5 space-y-2" role="status">
          <span className="text-sm">
            <StatusBadge status={application.status} /> ·{" "}
            {application.companyName}
          </span>
          <h2 className="text-xl">
            {application.status === "Pending"
              ? "Application received"
              : `Application ${application.status.toLowerCase()}`}
          </h2>
          <p>
            {user.role === "recruiter"
              ? "Your recruiter workspace is active."
              : application.status === "Approved"
                ? "Use the invitation shared by your administrator to finish setting up your workspace."
                : application.status === "Pending"
                  ? "Your application is awaiting review. You can return here to check its status."
                  : "You may submit a new application with updated information."}
          </p>
          <p className="text-sm">
            Submitted {new Date(application.createdAt).toLocaleDateString()}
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
          invitation.
        </Alert>
      ) : (
        <>
          {(!application || application.status === "Rejected") && (
            <ApplicationForm
              key={user.id}
              email={user.email}
              userId={user.id}
              name={user.name}
            />
          )}
          <AcceptForm approved={application?.status === "Approved"} />
        </>
      )}
    </>
  );
}
