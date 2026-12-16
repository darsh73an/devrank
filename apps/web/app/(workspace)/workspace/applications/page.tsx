import { EmptyState } from "../../../../components/ui";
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
import { requestApi } from "../../../../lib/api";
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
  const { items, hasMore } = await requestApi(
    "/api/v1/admin/recruiter-applications?" + queryFor(page),
    await getSessionToken(),
    ApiSuccessResponseSchema(ApplicationListSchema),
  );
  return (
    <>
      <PageHeader title="Recruiter applications" />
      <Toolbar role="navigation" aria-label="Application status">
        {["All", ...ApplicationStatusSchema.options].map((s) => (
          <Link
            key={s}
            className={
              "action " +
              ((status ?? "All") === s ? "action-primary" : "action-secondary")
            }
            href={s === "All" ? "/workspace/applications" : "?status=" + s}
          >
            {s}
          </Link>
        ))}
      </Toolbar>
      {items.length === 0 ? (
        <EmptyState title="No applications in this view." />
      ) : (
        <div
          className="workspace-table bg-surface"
          role="region"
          aria-label="Recruiter applications table"
          tabIndex={0}
        >
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {["Applicant", "Company", "Status", "Submitted"].map((k) => (
                  <th scope="col" className="p-3" key={k}>
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-line">
                  <td className="p-3">
                    <Link
                      className="underline"
                      href={"/workspace/applications/" + item.id}
                    >
                      {item.fullName}
                    </Link>
                  </td>
                  <td className="p-3">{item.companyName}</td>
                  <td className="p-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="p-3">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-4">
        {page > 1 && <Link href={"?" + queryFor(page - 1)}>Previous page</Link>}
        {hasMore && <Link href={"?" + queryFor(page + 1)}>Next page</Link>}
      </div>
    </>
  );
}
