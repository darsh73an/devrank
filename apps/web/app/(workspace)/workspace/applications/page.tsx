import { Alert, EmptyState } from "../../../../components/ui";
import { PageHeader, Toolbar } from "../../../../components/ui/PageLayout";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import Link from "next/link";
import {
  ApiSuccessResponseSchema,
  ApplicationListSchema,
  ApplicationStatusSchema,
  PaginationQuerySchema,
} from "@devrank/contracts";
import { getSessionToken } from "../../../../lib/session";
import { ApiClientError, requestApi } from "../../../../lib/api";
export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const query = await searchParams;
  const status = ApplicationStatusSchema.safeParse(query.status).data;
  const page = PaginationQuerySchema.shape.page.safeParse(query.page).data ?? 1;
  const queryFor = (n: number) =>
    new URLSearchParams({
      ...(status && { status }),
      page: String(n),
    }).toString();
  const data = await requestApi(
    "/api/v1/admin/recruiter-applications?" + queryFor(page),
    await getSessionToken(),
    ApiSuccessResponseSchema(ApplicationListSchema),
  ).catch((error) => {
    if (!(error instanceof ApiClientError)) throw error;
    return null;
  });
  const items = data?.items ?? [];
  const hasMore = data?.hasMore;
  return (
    <>
      <PageHeader
        title="Recruiter applications"
        description="Review requests for recruiter access and manage invitations from approved applications."
      />
      <Toolbar role="navigation" aria-label="Application status">
        {["All", ...ApplicationStatusSchema.options].map((s) => (
          <Link
            key={s}
            className={
              "action " +
              ((status ?? "All") === s ? "action-primary" : "action-secondary")
            }
            aria-current={(status ?? "All") === s ? "page" : undefined}
            href={s === "All" ? "/workspace/applications" : "?status=" + s}
          >
            {s}
          </Link>
        ))}
      </Toolbar>
      {!data ? (
        <Alert variant="error">
          Applications could not be loaded.{" "}
          <a className="underline" href={`?${queryFor(page)}`}>
            Retry
          </a>
        </Alert>
      ) : items.length === 0 ? (
        <EmptyState title="No applications in this view." />
      ) : (
        <div
          className="workspace-table bg-surface"
          role="region"
          aria-label="Recruiter applications table"
          tabIndex={0}
        >
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-muted text-xs text-foreground-muted">
              <tr>
                {["Applicant and company", "Status", "Submitted"].map((k) => (
                  <th scope="col" className="p-3" key={k}>
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-line">
                  <th
                    scope="row"
                    className="w-1/2 min-w-32 max-w-64 break-words p-3 font-semibold"
                  >
                    <Link
                      className="underline"
                      href={"/workspace/applications/" + item.id}
                    >
                      {item.fullName}
                    </Link>
                    <p className="mt-1 text-xs font-normal text-foreground-muted">
                      {item.companyName}
                    </p>
                  </th>
                  <td className="p-3">
                    <StatusBadge
                      status={item.cancelled ? "Cancelled" : item.status}
                    />
                  </td>
                  <td className="p-3">
                    <time dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleDateString()}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(page > 1 || hasMore) && (
        <nav
          className="flex flex-wrap items-center gap-3 text-sm"
          aria-label="Application pagination"
        >
          {page > 1 && (
            <Link
              className="action action-secondary"
              href={"?" + queryFor(page - 1)}
            >
              Previous page
            </Link>
          )}
          <span className="text-foreground-muted">Page {page}</span>
          {hasMore && (
            <Link
              className="action action-secondary"
              href={"?" + queryFor(page + 1)}
            >
              Next page
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
