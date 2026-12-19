import {
  PageHeader,
  SectionHeader,
} from "../../../../../components/ui/PageLayout";
import { StatusBadge } from "../../../../../components/ui/StatusBadge";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ApiSuccessResponseSchema,
  AdminApplicationSchema,
  IdSchema,
} from "@devrank/contracts";
import { getSessionToken } from "../../../../../lib/session";
import { requestApi, ApiClientError } from "../../../../../lib/api";
import { Information } from "../../../../(application)/become-a-recruiter/Information";
import { RescindInvitation } from "./RescindInvitation";
import { InvitationToken } from "../../InvitationToken";
import { ReviewForm } from "./ReviewForm";
export default async function ReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!IdSchema.safeParse(id).success) notFound();
  const row = await requestApi(
    "/api/v1/admin/recruiter-applications/" + id,
    await getSessionToken(),
    ApiSuccessResponseSchema(AdminApplicationSchema),
  ).catch((e) => {
    if (e instanceof ApiClientError && e.status === 404) notFound();
    throw e;
  });
  const invitation = row.invitation;
  const invitationStatus = invitation?.acceptedAt
    ? "Accepted"
    : invitation && new Date(invitation.expiresAt) <= new Date()
      ? "Expired"
      : invitation
        ? "Active"
        : "Unavailable";
  return (
    <>
      <PageHeader
        title={row.fullName}
        breadcrumbs={
          <nav aria-label="Breadcrumb">
            <Link className="text-sm underline" href="/workspace/applications">
              Recruiter applications
            </Link>
          </nav>
        }
        description={
          <span className="break-words">
            {row.details.designation} · {row.companyName}
          </span>
        }
        actions={
          <>
            <StatusBadge status={row.cancelled ? "Cancelled" : row.status} />
            {row.status !== "Rejected" && (
              <a href="#application-review" className="action action-secondary">
                {row.status === "Pending"
                  ? "Go to decision"
                  : "Go to invitation"}
              </a>
            )}
          </>
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.65fr)]">
        <section className="min-w-0 space-y-4">
          <div className="ui-card space-y-2 p-4">
            <SectionHeader>Submitted application</SectionHeader>
            <p className="break-words text-sm">{row.email}</p>
            <p className="text-sm text-foreground-muted">
              Submitted{" "}
              <time dateTime={row.createdAt}>
                {new Date(row.createdAt).toLocaleDateString()}
              </time>
              . The applicant accepted the accuracy declaration and usage terms.
            </p>
          </div>
          <Information values={row.details} />
        </section>
        <aside
          id="application-review"
          className="min-w-0 space-y-4 scroll-mt-20"
          aria-label="Review and invitation"
        >
          {row.status === "Pending" && <ReviewForm id={id} />}
          {row.status === "Approved" && (
            <section className="ui-card space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionHeader>Recruiter invitation</SectionHeader>
                <StatusBadge status={invitationStatus} />
              </div>
              {invitation && invitationStatus === "Active" ? (
                <>
                  <InvitationToken invitation={invitation} />
                  <RescindInvitation id={invitation.id} />
                </>
              ) : invitation && invitationStatus === "Accepted" ? (
                <p className="text-sm">
                  Accepted on{" "}
                  {new Date(invitation.acceptedAt!).toLocaleString()}.
                </p>
              ) : (
                <>
                  {invitation && (
                    <p className="text-sm">
                      Expired on{" "}
                      {new Date(invitation.expiresAt).toLocaleString()}.
                    </p>
                  )}
                  <ReviewForm id={id} renew />
                </>
              )}
            </section>
          )}
          <section className="ui-card space-y-3 p-4">
            <SectionHeader>Review history</SectionHeader>
            {row.reviewNote && (
              <p className="break-words text-sm">
                <strong>Internal review note</strong>
                <br />
                {row.reviewNote}
              </p>
            )}
            {row.history.length ? (
              <ol className="divide-y divide-line text-sm">
                {row.history.map((event, index) => (
                  <li className="space-y-1 py-2" key={index}>
                    <p className="font-medium capitalize">
                      {event.action.split(".").pop()?.replaceAll("_", " ")}
                    </p>
                    <p className="text-foreground-muted">
                      <time dateTime={event.createdAt}>
                        {new Date(event.createdAt).toLocaleString()}
                      </time>
                      {event.actorUserId && (
                        <span className="block break-all">
                          Reviewer {event.actorUserId}
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-foreground-muted">
                No review activity recorded.
              </p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
