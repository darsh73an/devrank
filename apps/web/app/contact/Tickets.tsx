import { PageMain, PageHeader } from "../../components/ui/PageLayout";
import { TicketForm } from "./TicketForm";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Badge, EmptyState } from "../../components/ui";
import Form from "next/form";
import { ticketReference } from "@devrank/contracts";
import Link from "../../components/nav/GuardedLink";
import {
  supportCategory,
  supportPriority,
  supportStatus,
} from "@devrank/contracts";
import { ApiClientError, apiFetch } from "../../lib/api";
import { getSessionToken } from "../../lib/session";
import { updateTicket } from "./actions";
type Ticket = {
  reference: string;
  subject: string;
  status: string;
  category: string;
  name?: string;
  email?: string;
  priority?: string;
  ownerId?: string | null;
  createdAt: string;
  message: string;
  replies: { message: string; administrator: boolean; createdAt: string }[];
};
const displayStatus = (value: string) =>
  value === "InProgress" ? "In Progress" : value;
export type TicketParams = Promise<
  Record<string, string | string[] | undefined>
>;
export async function Tickets({
  admin = false,
  searchParams,
}: {
  admin?: boolean;
  searchParams: TicketParams;
}) {
  const token = await getSessionToken(),
    params = await searchParams;
  const query = new URLSearchParams(
    Object.entries(params).filter(
      (x): x is [string, string] => typeof x[1] === "string" && x[1] !== "",
    ),
  );
  const ref = query.get("ticket"),
    path = admin ? "/workspace/support" : "/contact/tickets";
  query.delete("ticket");
  if (ref && !ticketReference.safeParse(ref).success)
    return <p role="alert">Invalid ticket reference.</p>;
  const res = await apiFetch(
    "/api/v1/" +
      (admin ? "admin/" : "") +
      "support" +
      (ref ? "/" + encodeURIComponent(ref) : "?" + query),
    token,
  ).catch((error) => {
    if (!admin || !(error instanceof ApiClientError)) throw error;
    return null;
  });
  const body = res?.ok ? (await res.json()).data : null;
  const ticket: Ticket = body;
  const selects = [
    ["category", supportCategory.options],
    ["status", supportStatus.options],
    ["priority", supportPriority.options],
  ] as const;
  const title = admin ? "Support tickets" : "My Support Tickets";
  const page = Number(query.get("page") || 1);
  function pageHref(n: number) {
    const q = new URLSearchParams(query);
    q.set("page", String(n));
    return path + "?" + q;
  }
  return (
    <>
      <PageMain className="space-y-4">
        <PageHeader
          title={admin && ref && body ? ticket.subject : title}
          description={
            admin
              ? ref && body
                ? `${ticket.category} · ${ref}`
                : "Triage requests, reply to submitters and update ticket status."
              : undefined
          }
          breadcrumbs={
            admin && ref ? (
              <nav aria-label="Breadcrumb">
                <Link
                  className="text-sm underline"
                  href={path + (query.size ? "?" + query : "")}
                >
                  Support tickets
                </Link>
              </nav>
            ) : undefined
          }
          actions={
            !admin && (
              <Link href="/contact" className="action action-secondary">
                New support request
              </Link>
            )
          }
        />
        {!body ? (
          <p role="alert">
            Unable to load tickets. Check your access and try again.{" "}
            <a
              className="underline"
              href={
                path +
                "?" +
                (ref ? new URLSearchParams({ ticket: ref }) : query)
              }
            >
              Retry loading tickets
            </a>
          </p>
        ) : ref ? (
          <section className="ui-card p-5 space-y-4 break-words">
            {!admin && (
              <>
                <Link href={path}>Back to tickets</Link>
                <h2>{ticket.subject}</h2>
              </>
            )}
            <p
              className={
                admin ? "flex flex-wrap items-center gap-2" : undefined
              }
            >
              {!admin && (
                <>
                  {ref} · {ticket.category} ·{" "}
                </>
              )}
              {admin && ticket.priority && <Priority value={ticket.priority} />}
              <StatusBadge
                status={ticket.status}
                label={displayStatus(ticket.status)}
              />
            </p>
            {!admin && <p className="whitespace-pre-wrap">{ticket.message}</p>}
            {admin && (
              <div className="space-y-1 text-sm">
                <p>
                  <strong>{ticket.name}</strong> · {ticket.email}
                </p>
                <p className="text-foreground-muted">
                  {ticket.ownerId
                    ? "Authenticated account"
                    : "Guest submission. Responses are stored internally without email delivery."}
                </p>
              </div>
            )}
            <h3 className={admin ? "section-heading" : undefined}>
              Conversation
            </h3>
            {admin && (
              <article className="space-y-2 rounded-lg bg-surface-muted p-4 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>Original request</strong>
                  <time
                    className="text-foreground-muted"
                    dateTime={ticket.createdAt}
                  >
                    {new Date(ticket.createdAt).toLocaleString()}
                  </time>
                </div>
                <p className="whitespace-pre-wrap">{ticket.message}</p>
              </article>
            )}
            {!ticket.replies.length && <p>No replies yet.</p>}
            {ticket.replies.map((r, i) => (
              <article
                key={i}
                className={
                  admin
                    ? "space-y-2 rounded-lg border border-line p-4 text-sm"
                    : "border-t border-line py-2"
                }
              >
                <strong>
                  {r.administrator ? "DevRank support" : "Submitter"}
                </strong>{" "}
                · {new Date(r.createdAt).toLocaleString()}
                <p className="whitespace-pre-wrap">{r.message}</p>
              </article>
            ))}
            {["Open", "InProgress"].includes(ticket.status) && (
              <TicketForm
                label={
                  admin && !ticket.ownerId
                    ? "Save internal response"
                    : "Post reply"
                }
                action={updateTicket.bind(null, admin, ref)}
              >
                <label>
                  Reply
                  <textarea name="message" required maxLength={6000} />
                </label>
              </TicketForm>
            )}
            {admin && (
              <section className="space-y-3 border-t border-line pt-4">
                <h3 className="section-heading">Ticket settings</h3>
                <TicketForm
                  settings
                  label="Update ticket"
                  action={updateTicket.bind(null, true, ref)}
                >
                  {selects.slice(1).map(([k, opts]) => (
                    <label key={k}>
                      {k[0].toUpperCase() + k.slice(1)}
                      <select name={k} defaultValue={ticket[k]}>
                        {opts.map((v) => (
                          <option key={v} value={v}>
                            {displayStatus(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </TicketForm>
              </section>
            )}
          </section>
        ) : (
          <>
            {admin && (
              <>
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {["Total", "Open", "InProgress", "Resolved"].map((s) => (
                    <div key={s} className="ui-card space-y-1 p-3">
                      <dt className="text-sm text-foreground-muted">
                        {displayStatus(s)}
                      </dt>
                      <dd className="text-xl font-semibold tabular-nums">
                        {body.metrics
                          .filter(
                            (x: { status: string }) =>
                              s === "Total" || s === x.status,
                          )
                          .reduce(
                            (n: number, x: { _count: number }) => n + x._count,
                            0,
                          )}
                      </dd>
                    </div>
                  ))}
                </dl>
                <Form
                  action={path}
                  prefetch={false}
                  className="ui-card p-4 support-form grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <label>
                    Search
                    <input
                      name="q"
                      maxLength={160}
                      defaultValue={query.get("q") || ""}
                    />
                  </label>
                  {selects.map(([k, opts]) => (
                    <label key={k}>
                      {k[0].toUpperCase() + k.slice(1)}
                      <select name={k} defaultValue={query.get(k) || ""}>
                        <option value="">All</option>
                        {opts.map((v) => (
                          <option key={v} value={v}>
                            {displayStatus(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <button className="action action-primary">
                    Filter tickets
                  </button>
                </Form>
              </>
            )}
            {admin && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-heading">
                  {body.total}{" "}
                  {body.total === 1 ? "matching ticket" : "matching tickets"}
                </h2>
                {selects.some(([key]) => query.has(key)) || query.has("q") ? (
                  <Link href={path} className="text-sm underline">
                    Clear filters
                  </Link>
                ) : null}
              </div>
            )}
            {admin && body.tickets.length ? (
              <div
                className="workspace-table bg-surface"
                tabIndex={0}
                role="region"
                aria-label="Support queue"
              >
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-muted text-xs text-foreground-muted">
                    <tr>
                      {["Ticket", "Status", "Priority", "Created"].map(
                        (label) => (
                          <th key={label} scope="col" className="px-3 py-2">
                            {label}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {body.tickets.map((row: Ticket) => (
                      <tr key={row.reference} className="align-top">
                        <th
                          scope="row"
                          className="w-1/2 min-w-32 max-w-80 px-3 py-3 break-words"
                        >
                          <Link
                            className="underline"
                            href={`${path}?${new URLSearchParams([...query, ["ticket", row.reference]])}`}
                          >
                            {row.subject}
                          </Link>
                          <p className="mt-1 text-xs font-normal text-foreground-muted">
                            {row.category} · {row.email}
                          </p>
                        </th>
                        <td className="px-3 py-3">
                          <StatusBadge
                            status={row.status}
                            label={displayStatus(row.status)}
                          />
                        </td>
                        <td className="px-3 py-3">
                          {row.priority && <Priority value={row.priority} />}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <time dateTime={row.createdAt}>
                            {new Date(row.createdAt).toLocaleDateString()}
                          </time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : body.tickets.length ? (
              <div className="ui-card overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      {[
                        "Reference",
                        "Subject",
                        "Category",
                        "Status",
                        "Created",
                        "",
                      ].map((v) => (
                        <th className="p-2" key={v}>
                          {v}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {body.tickets.map((t: Ticket) => (
                      <tr key={t.reference} className="border-t border-line">
                        {[
                          t.reference,
                          t.subject,
                          t.category,
                          <StatusBadge
                            key="status"
                            status={t.status}
                            label={displayStatus(t.status)}
                          />,
                          new Date(t.createdAt).toLocaleDateString(),
                        ].map((v, i) => (
                          <td key={i} className="p-2">
                            {v}
                          </td>
                        ))}
                        <td>
                          <Link href={path + "?ticket=" + t.reference}>
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No tickets found"
                description={
                  admin
                    ? "Change the selected filters to see more tickets."
                    : "Create a support request or change the selected filters."
                }
              />
            )}
            <nav
              className="flex flex-wrap items-center gap-4 text-sm"
              aria-label="Ticket pagination"
            >
              {page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}
              {admin && (page > 1 || page * 20 < body.total) && (
                <span className="text-foreground-muted">Page {page}</span>
              )}
              {page < 100000 && page * 20 < body.total && (
                <Link href={pageHref(page + 1)}>Next</Link>
              )}
            </nav>
          </>
        )}
      </PageMain>
    </>
  );
}

function Priority({ value }: { value: string }) {
  return (
    <Badge
      variant={
        value === "Urgent" ? "danger" : value === "High" ? "warning" : "default"
      }
    >
      {value}
    </Badge>
  );
}
