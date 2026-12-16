import { PageHeader } from "../../../../../components/ui/PageLayout";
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
import { Information } from "../../../become-a-recruiter/Information";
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
  return (
    <>
      <PageHeader
        title={row.fullName}
        breadcrumbs={
          <nav aria-label="Breadcrumb">
            <Link href="/workspace/applications">Recruiter applications</Link>
          </nav>
        }
        description={
          <p>
            {row.email} · <StatusBadge status={row.status} />
          </p>
        }
      />
      <Information values={row.details} />
      <p>Accuracy declaration and usage terms accepted at submission.</p>
      {row.status === "Pending" && <ReviewForm id={id} />}
      {row.status === "Approved" &&
        (!row.invitation ||
          (!row.invitation.acceptedAt &&
            new Date(row.invitation.expiresAt) <= new Date())) && (
          <ReviewForm id={id} renew />
        )}
      {row.invitation && (
        <section className="ui-card p-4 space-y-3">
          <h2>Recruiter invitation</h2>
          {row.invitation.acceptedAt ? (
            "Accepted"
          ) : new Date(row.invitation.expiresAt) <= new Date() ? (
            "Expired"
          ) : (
            <InvitationToken invitation={row.invitation} />
          )}
        </section>
      )}
      <section className="ui-card p-4 space-y-3">
        <h2>Review history</h2>
        {row.reviewNote && (
          <p className="break-words">Internal review note · {row.reviewNote}</p>
        )}
        <ul>
          {row.history.map((event, index) => (
            <li key={index}>
              {new Date(event.createdAt).toLocaleString()} ·{" "}
              {event.action.split(".").pop()?.replaceAll("_", " ")} ·{" "}
              {event.actorUserId}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
