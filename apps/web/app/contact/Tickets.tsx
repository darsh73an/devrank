import { PageMain, PageHeader } from "../../components/ui/PageLayout";
import { TicketForm } from "./TicketForm";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Alert, Badge, EmptyState } from "../../components/ui";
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
  replies: {
    id?: string;
    guestState?: "Draft" | "Failed" | "StaffConfirmed" | null;
    guestRecordedAt?: string | null;
    message: string;
    administrator: boolean;
    createdAt: string;
  }[];
};
const guestLabel = {
  StaffConfirmed: "Staff confirmed manual send · receipt unknown",
  Failed: "Manual send failed",
  Draft: "Guest reply draft · unsent",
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
  const token = await getSessionToken(admin ? undefined : "/contact/tickets"),
    params = await searchParams;
  const query = new URLSearchParams(
    Object.entries(params).filter(
      (x): x is [string, string] => typeof x[1] === "string" && x[1] !== "",
    ),
  );
  const ref = query.get("ticket"),
    path = admin ? "/workspace/support" : "/contact/tickets";
  query.delete("ticket");
  const invalidReference =
    ref !== null && !ticketReference.safeParse(ref).success;
  const res = invalidReference
    ? null
    : await apiFetch(
        "/api/v1/" +
          (admin ? "admin/" : "") +
          "support" +
          (ref ? "/" + encodeURIComponent(ref) : "?" + query),
        token,
      ).catch((error) => {
        if (!(error instanceof ApiClientError)) throw error;
        return null;
      });
  const body = res?.ok ? (await res.json()).data : null;
  const ticket: Ticket = body;
  const guest = admin && ticket?.ownerId === null;
  const active = ["Open", "InProgress"].includes(ticket?.status);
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
      <PageMain className="space-y-4 [&_h1]:[overflow-wrap:anywhere]">
        <PageHeader
          title={ref && body ? ticket.subject : title}
          description={
            ref && body ? (
              <span className="[overflow-wrap:anywhere]">
                {ticket.category} · {ref}
              </span>
            ) : admin ? (
              "Triage requests, reply to submitters and update ticket status."
            ) : (
              "Track the support requests you submitted while signed in."
            )
          }
          breadcrumbs={
            ref !== null && (
              <nav aria-label="Breadcrumb">
                <Link
                  className="inline-flex min-h-9 items-center text-sm text-accent underline"
                  href={path + (query.size ? "?" + query : "")}
                >
                  {title}
                </Link>
              </nav>
            )
          }
          actions={
            !admin &&
            ref === null && (
              <Link
                href="/contact#support-request"
                className="action action-primary"
              >
                New support request
              </Link>
            )
          }
        />
        {!body ? (
          invalidReference || res?.status === 404 ? (
            <EmptyState
              title="Ticket unavailable"
              description="Check the reference or return to your ticket list."
            />
          ) : (
            <Alert variant="error">
              Unable to load tickets.{" "}
              <a
                className="underline"
                href={
                  path +
                  "?" +
                  (ref
                    ? new URLSearchParams([...query, ["ticket", ref]])
                    : query)
                }
              >
                Try again
              </a>
            </Alert>
          )
        ) : ref ? (
          <section className="ui-card space-y-4 p-4 [overflow-wrap:anywhere] sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                status={ticket.status}
                label={displayStatus(ticket.status)}
              />
              {admin && ticket.priority && <Priority value={ticket.priority} />}
            </div>
            {admin && (
              <div className="space-y-1 text-sm">
                <p>
                  <strong>{ticket.name}</strong> · {ticket.email}
                </p>
                <p className="text-foreground-muted">
                  {ticket.ownerId
                    ? "Authenticated account"
                    : "Guest submission · unverified address. DevRank sends no email. Save a draft, then use the approved support mailbox. Check the address and sent folder first. Ask for verification before discussing private matters. Never forward the original message, links or secrets."}
                </p>
              </div>
            )}
            <h2 className="section-heading">Conversation</h2>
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
            {!ticket.replies.length && (
              <p>{guest ? "No notes or drafts yet." : "No replies yet."}</p>
            )}
            {ticket.replies.map((r, i) => (
              <article
                key={r.id ?? i}
                className="space-y-2 rounded-lg border border-line p-4 text-sm"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>
                    {guest
                      ? r.guestState
                        ? guestLabel[r.guestState]
                        : "Internal note"
                      : r.administrator
                        ? "DevRank support"
                        : admin
                          ? "Submitter"
                          : "You"}
                  </strong>
                  <time
                    className="text-foreground-muted"
                    dateTime={r.createdAt}
                  >
                    {new Date(r.createdAt).toLocaleString()}
                  </time>
                </div>
                <p className="whitespace-pre-wrap">{r.message}</p>
                {guest && r.guestRecordedAt && (
                  <p>
                    Outcome recorded{" "}
                    {new Date(r.guestRecordedAt).toLocaleString()}
                  </p>
                )}
                {guest &&
                  active &&
                  r.id &&
                  (r.guestState === "Draft" || r.guestState === "Failed") && (
                    <TicketForm
                      action={updateTicket.bind(null, true, ref)}
                      label="Record manual outcome"
                      success="Manual outcome recorded. DevRank sent no email."
                    >
                      <input type="hidden" name="replyId" value={r.id} />
                      <label>
                        External mailbox outcome
                        <select name="outcome" defaultValue="" required>
                          <option value="" disabled>
                            Select an outcome
                          </option>
                          <option value="StaffConfirmed">
                            I sent this reply to the listed address
                          </option>
                          {r.guestState === "Draft" && (
                            <option value="Failed">The send failed</option>
                          )}
                        </select>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          required
                          name="confirmed"
                          value="yes"
                        />
                        I checked the external mailbox and confirm this record.
                      </label>
                    </TicketForm>
                  )}
              </article>
            ))}
            {guest && active && (
              <TicketForm
                action={updateTicket.bind(null, true, ref)}
                label="Save guest reply draft"
                success="Draft saved. Send manually outside DevRank."
              >
                <input type="hidden" name="kind" value="guestDraft" />
                <label>
                  Guest reply draft (no automatic email)
                  <textarea name="message" required maxLength={6000} />
                </label>
              </TicketForm>
            )}
            {active ? (
              <TicketForm
                success={guest ? "Internal note saved." : undefined}
                label={guest ? "Save internal note" : "Post reply"}
                action={updateTicket.bind(null, admin, ref)}
              >
                <label>
                  {guest ? "Internal note (staff only)" : "Reply"}
                  <textarea name="message" required maxLength={6000} />
                </label>
              </TicketForm>
            ) : (
              <p className="rounded-md border border-line bg-surface-muted p-3 text-sm text-foreground-muted">
                Replies are available on open and in-progress tickets.
              </p>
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
            )}
            <Form
              action={path}
              prefetch={false}
              className={
                "ui-card p-4 support-form grid items-end gap-3 sm:grid-cols-2 " +
                (admin
                  ? "xl:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                  : "lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_auto]")
              }
            >
              <label>
                Search
                <input
                  name="q"
                  maxLength={160}
                  defaultValue={query.get("q") || ""}
                />
              </label>
              {(admin ? selects : selects.slice(0, 2)).map(([k, opts]) => (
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
              <button className="action action-primary">Filter tickets</button>
            </Form>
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
              <ul
                aria-label="Support requests"
                className="ui-card divide-y divide-line"
              >
                {body.tickets.map((t: Ticket) => (
                  <li key={t.reference}>
                    <Link
                      className="grid min-w-0 gap-2 rounded-lg p-4 hover:bg-surface-muted focus-visible:-outline-offset-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
                      href={`${path}?${new URLSearchParams([...query, ["ticket", t.reference]])}`}
                    >
                      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                        <h3 className="text-sm font-semibold text-accent underline">
                          {t.subject}
                        </h3>
                        <p className="text-sm text-foreground-muted">
                          {t.category} ·{" "}
                          <time dateTime={t.createdAt}>
                            {new Date(t.createdAt).toLocaleDateString()}
                          </time>
                        </p>
                        <p className="text-xs text-foreground-muted">
                          {t.reference}
                        </p>
                      </div>
                      <span>
                        <StatusBadge
                          status={t.status}
                          label={displayStatus(t.status)}
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No tickets found"
                description={
                  admin ||
                  query.has("q") ||
                  query.has("status") ||
                  query.has("category")
                    ? "Change the selected filters to see more tickets."
                    : "Support requests you submit from this account will appear here."
                }
              />
            )}
            {(page > 1 || page * 20 < body.total) && (
              <nav
                className="flex flex-wrap items-center gap-4 text-sm [&_a]:text-accent [&_a]:underline"
                aria-label="Ticket pagination"
              >
                {page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}
                {(page > 1 || page * 20 < body.total) && (
                  <span className="text-foreground-muted">Page {page}</span>
                )}
                {page < 100000 && page * 20 < body.total && (
                  <Link href={pageHref(page + 1)}>Next</Link>
                )}
              </nav>
            )}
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
