"use client";
import { notify } from "../../components/ui/Toast";
import { Button, Alert } from "../../components/ui";
import { useFormChanges } from "../../lib/unsaved";
import { useRef, useState } from "react";
import Link from "../../components/nav/GuardedLink";
import { supportCategory } from "@devrank/contracts";
import { submitSupport } from "./actions";
const cards = [
  ["Developer Support", 1, "Code profiles and evaluations", "⌘"],
  ["Recruiter Support", 3, "Applications and hiring tools", "◎"],
  ["Report an Issue", 5, "Platform errors and unexpected results", "⚑"],
  ["General Enquiries", 8, "Questions, feedback and suggestions", "✉"],
] as const;
export function ContactForm({
  name,
  email,
  signedIn,
  privacyRequest = false,
  subject,
}: {
  name: string;
  email: string;
  signedIn: boolean;
  privacyRequest?: boolean;
  subject?: string;
}) {
  const changes = useFormChanges();
  const [length, setLength] = useState(0);
  const [category, select] = useState<string>(
    privacyRequest ? "Privacy and data requests" : "General enquiries",
  );
  const [busy, setBusy] = useState(false),
    [reference, confirm] = useState(""),
    [error, setError] = useState("");
  const lock = useRef(false),
    key = useRef("");
  if (reference)
    return (
      <section className="ui-card p-6 space-y-3" role="status">
        <h2>Support request received</h2>
        <p>
          Your ticket reference is{" "}
          <strong className="break-all">{reference}</strong>.
        </p>
        {signedIn ? (
          <Link href="/contact/tickets">View My Support Tickets</Link>
        ) : (
          <p>
            Save this reference. Guest requests have no online ticket tracking.
          </p>
        )}
      </section>
    );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([title, i, description, icon]) => (
          <button
            key={title}
            type="button"
            aria-pressed={category === supportCategory.options[i]}
            className="ui-card p-4 text-left aria-pressed:border-brand"
            onClick={() => select(supportCategory.options[i])}
          >
            <span aria-hidden="true" className="text-brand">
              {icon}
            </span>
            <strong className="block">{title}</strong>
            <small>{description}</small>
          </button>
        ))}
      </div>
      <form
        id="support-request"
        ref={changes.ref}
        className="ui-card p-5 grid gap-4 sm:grid-cols-2 support-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError("");
          try {
            key.current ||= crypto.randomUUID();
            const result = await submitSupport(
              new FormData(event.currentTarget),
              key.current,
            );
            if (result.reference) {
              confirm(result.reference);
              notify("success", "Support request received.");
            } else {
              const message = result.error || "Submission failed. Try again.";
              setError(message);
              notify("error", message);
            }
          } catch {
            setError("Unable to submit. Please try again.");
            notify("error", "Unable to submit. Please try again.");
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        <h2 className="sm:col-span-2">Submit a support request</h2>
        <label>
          Full name
          <input
            name="name"
            autoComplete="name"
            required
            maxLength={100}
            defaultValue={name}
          />
        </label>
        <label>
          Email address
          <input
            name="email"
            autoComplete="email"
            type="email"
            required
            maxLength={254}
            readOnly={signedIn}
            defaultValue={email}
          />
        </label>
        <label>
          Support category
          <select
            name="category"
            value={category}
            onChange={(e) => select(e.target.value)}
          >
            {supportCategory.options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Subject
          <input
            name="subject"
            required
            maxLength={160}
            defaultValue={subject}
          />
        </label>
        <label className="sm:col-span-2">
          Message
          <textarea
            name="message"
            required
            maxLength={6000}
            rows={5}
            aria-describedby="message-length"
            onChange={(e) => setLength(e.currentTarget.value.length)}
          />
          <small id="message-length" className="text-foreground-muted">
            {length} / 6000
          </small>
        </label>
        <input hidden name="website" tabIndex={-1} autoComplete="off" />
        <div className="sm:col-span-2 space-y-2">
          <p>Leave out passwords, API keys and invitation tokens.</p>
          {!signedIn && (
            <p>
              Guest submissions are private and cannot be tracked online. Sign
              in before submitting to follow the conversation.
            </p>
          )}
          {signedIn && !email && (
            <p>Verify your primary email before submitting.</p>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          <Button loading={busy} disabled={busy || (signedIn && !email)}>
            {busy ? "Submitting…" : "Submit request"}
          </Button>
        </div>
      </form>
    </>
  );
}
