import { PageMain, PageHeader } from "../../components/ui/PageLayout";
import { TicketForm } from "./TicketForm";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { EmptyState } from "../../components/ui";
import Form from "next/form";
import { ticketReference } from "@devrank/contracts";
import Link from "../../components/nav/GuardedLink";
import {
  supportCategory,
  supportPriority,
  supportStatus,
} from "@devrank/contracts";
import { apiFetch } from "../../lib/api";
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
  );
  const body = res.ok ? (await res.json()).data : null;
  const ticket: Ticket = body;
  const selects = [
    ["category", supportCategory.options],
    ["status", supportStatus.options],
    ["priority", supportPriority.options],
  ] as const;
  const title = admin ? "Support Tickets" : "My Support Tickets";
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
          title={title}
          actions={
            <Link href="/contact" className="action action-secondary">
              New support request
            </Link>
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
            <Link href={path}>Back to tickets</Link>
            <h2>{ticket.subject}</h2>
            <p>
              {ref} · {ticket.category} ·{" "}
              <StatusBadge
                status={ticket.status}
                label={displayStatus(ticket.status)}
              />
            </p>
            <p className="whitespace-pre-wrap">{ticket.message}</p>
            {admin && (
              <p>
                {ticket.name} · {ticket.email} ·{" "}
                {ticket.ownerId
                  ? "Authenticated account"
                  : "Guest submission. Responses are stored internally without email delivery."}
              </p>
            )}
            <h3>Conversation</h3>
            {!ticket.replies.length && <p>No replies yet.</p>}
            {ticket.replies.map((r, i) => (
              <article key={i} className="border-t border-line py-2">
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
              <TicketForm
                settings
                label="Update ticket"
                action={updateTicket.bind(null, true, ref)}
              >
                {selects.slice(1).map(([k, opts]) => (
                  <label key={k}>
                    {k}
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
            )}
          </section>
        ) : (
          <>
            {admin && (
              <>
                <div className="flex flex-wrap gap-4">
                  {["Total", "Open", "InProgress", "Resolved"].map((s) => (
                    <p key={s}>
                      {displayStatus(s)}{" "}
                      <strong>
                        {body.metrics
                          .filter(
                            (x: { status: string }) =>
                              s === "Total" || s === x.status,
                          )
                          .reduce(
                            (n: number, x: { _count: number }) => n + x._count,
                            0,
                          )}
                      </strong>
                    </p>
                  ))}
                </div>
                <Form
                  action={path}
                  prefetch={false}
                  className="ui-card p-4 support-form flex flex-wrap gap-3"
                >
                  <label>
                    Search
                    <input name="q" defaultValue={query.get("q") || ""} />
                  </label>
                  {selects.map(([k, opts]) => (
                    <label key={k}>
                      {k}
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
                  <button className="action action-secondary">Filter</button>
                </Form>
              </>
            )}
            {body.tickets.length ? (
              <div className="ui-card overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      {[
                        "Reference",
                        "Subject",
                        "Category",
                        ...(admin ? ["Submitter", "Priority"] : []),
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
                          ...(admin ? [t.email, t.priority] : []),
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
                description="Create a support request or change the selected filters."
              />
            )}
            <nav className="flex gap-4">
              {page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}
              {page * 20 < body.total && (
                <Link href={pageHref(page + 1)}>Next</Link>
              )}
            </nav>
          </>
        )}
      </PageMain>
    </>
  );
}
