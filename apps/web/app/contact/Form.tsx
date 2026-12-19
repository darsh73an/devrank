"use client";

import { Button, Alert } from "../../components/ui";
import { useFormChanges } from "../../lib/unsaved";
import { useRef, useState } from "react";
import Link from "../../components/nav/GuardedLink";
import { supportCategory } from "@devrank/contracts";
import { submitSupport } from "./actions";

const topicGroups = {
  "Developer support": [
    "Developer evaluation and scoring",
    "Platform linking and verification",
  ],
  "Recruiter support": [
    "Recruiter application and approval",
    "Recruiter dashboard and hiring",
  ],
  "Report an issue": ["Technical issues"],
  "General enquiries": [
    "General enquiries",
    "Account and authentication",
    "Privacy and data requests",
    "Feedback and suggestions",
  ],
} as const satisfies Record<
  string,
  readonly (typeof supportCategory.options)[number][]
>;

export function ContactForm({
  name,
  email,
  signedIn,
  assessment,
  privacyRequest = false,
  subject,
}: {
  name: string;
  email: string;
  signedIn: boolean;
  assessment?: { id: string; components: { key: string; label: string }[] };
  privacyRequest?: boolean;
  subject?: string;
}) {
  const changes = useFormChanges();
  const [length, setLength] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const key = useRef("");

  if (reference)
    return (
      <section
        id="support-request"
        className="ui-card space-y-3 p-4 sm:p-5"
        role="status"
      >
        <h2
          className="section-heading"
          tabIndex={-1}
          ref={(heading) => heading?.focus()}
        >
          Support request received
        </h2>
        <p>
          Your ticket reference is{" "}
          <strong className="break-all">{reference}</strong>.
        </p>
        {signedIn ? (
          <Link
            className="action action-primary"
            href={`/contact/tickets?ticket=${encodeURIComponent(reference)}`}
          >
            Open your ticket
          </Link>
        ) : (
          <p className="text-sm text-foreground-muted">
            Save this reference. Guest requests have no online ticket tracking.
            Staff may follow up manually at the address you provided.
          </p>
        )}
      </section>
    );

  return (
    <form
      id="support-request"
      ref={changes.ref}
      aria-busy={busy}
      className="ui-card support-form space-y-4 p-4 sm:p-5"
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
          if (result.reference) setReference(result.reference);
          else setError(result.error || "Submission failed. Try again.");
        } catch {
          setError("Unable to submit. Try again.");
        } finally {
          lock.current = false;
          setBusy(false);
        }
      }}
    >
      <header>
        <h2 className="section-heading">Submit a support request</h2>
        <p className="mt-1 text-sm text-foreground-muted">
          All fields are required.
        </p>
      </header>
      <fieldset inert={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
        {assessment && (
          <>
            <input type="hidden" name="scoreId" value={assessment.id} />
            <label className="sm:col-span-2">
              Assessment component
              <select name="component" required>
                {assessment.components.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {assessment ? (
          <input
            type="hidden"
            name="category"
            value="Developer evaluation and scoring"
          />
        ) : (
          <label className="sm:col-span-2">
            Support category
            <select
              name="category"
              defaultValue={
                privacyRequest
                  ? "Privacy and data requests"
                  : "General enquiries"
              }
            >
              {Object.entries(topicGroups).map(([group, categories]) => (
                <optgroup key={group} label={group}>
                  {categories.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <label className="sm:col-span-2">
          Subject
          <input
            name="subject"
            required
            maxLength={160}
            defaultValue={subject}
          />
        </label>
        <div className="sm:col-span-2">
          <label htmlFor="support-message">Message</label>
          <textarea
            id="support-message"
            name="message"
            required
            maxLength={6000}
            rows={5}
            aria-describedby="support-message-help"
            onChange={(event) => setLength(event.currentTarget.value.length)}
          />
          <span
            id="support-message-help"
            className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs font-normal text-foreground-muted"
          >
            <span>Leave out passwords, API keys and invitation tokens.</span>
            <span>{length} / 6000</span>
          </span>
        </div>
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
        <label className="min-w-0">
          {signedIn ? "Verified email address" : "Email address"}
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
        <input hidden name="website" tabIndex={-1} autoComplete="off" />
      </fieldset>
      {!signedIn && (
        <p className="text-sm text-foreground-muted">
          Staff may reply manually by email. There is no automated email or
          online tracking for guests. Check your address. Sign in before
          submitting private account questions.
        </p>
      )}
      {signedIn && !email && (
        <Alert variant="warning">
          Verify your primary email in{" "}
          <Link className="underline" href="/settings/security">
            account settings
          </Link>{" "}
          before submitting.
        </Alert>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      <Button type="submit" loading={busy} disabled={signedIn && !email}>
        {busy ? "Submitting…" : "Submit request"}
      </Button>
    </form>
  );
}
