"use client";
import { useUnsavedChanges } from "../../../lib/unsaved";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { RecruiterApplicationInputSchema } from "@devrank/contracts";
import { Alert, Button } from "../../../components/ui";
import { useOperation } from "../../../lib/use-operation";
import { Information } from "./Information";
import { sections, labels } from "./fields";
import { submitApplication } from "./actions";
type Field = keyof typeof labels;
type Values = Partial<Record<Field, string>>;
function draftContent(values: Values) {
  return JSON.stringify(
    Object.keys(labels).map((key) => values[key as Field] ?? ""),
  );
}
export function ApplicationForm({
  email,
  userId,
  name,
}: {
  email: string;
  userId: string;
  name: string | null;
}) {
  const [values, setValues] = useState<Values>({ fullName: name ?? "" });
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const submitted = useRef(false);
  const saved = useRef(draftContent({ fullName: name ?? "" }));
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(0);
  useEffect(() => {
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
  }, [step]);
  useUnsavedChanges(
    () =>
      !submitted.current &&
      (saved.current !== draftContent(values) ||
        !!form.current?.querySelector("input[type=checkbox]:checked")),
  );
  const key = "devrank-recruiter-draft-" + userId;
  const operation = useOperation();
  const router = useRouter();
  useEffect(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (draft && typeof draft === "object") {
        const restored = Object.fromEntries(
          Object.entries(draft).filter(
            ([k, v]) => Object.hasOwn(labels, k) && typeof v === "string",
          ),
        );
        const restoredValues = restored as Values;
        saved.current = draftContent(restoredValues);
        setValues(restoredValues);
      }
    } catch {
      /* Storage is optional. */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (ready)
      try {
        sessionStorage.setItem(key, JSON.stringify(values));
        saved.current = draftContent(values);
      } catch {
        /* Storage is optional. */
      }
  }, [key, ready, values]);
  const group = sections[step];
  return (
    <form
      ref={form}
      className="space-y-5"
      aria-busy={operation.busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (group) {
          const issues: Partial<Record<Field, string>> = {};
          for (const field of group.fields) {
            const result = RecruiterApplicationInputSchema.shape[
              field
            ].safeParse(values[field]);
            if (!result.success) issues[field] = result.error.issues[0].message;
          }
          setErrors(issues);
          if (!Object.keys(issues).length) setStep(step + 1);
        } else {
          const declaration = new FormData(event.currentTarget);
          void operation.execute(
            () =>
              submitApplication({
                ...values,
                accurate: declaration.has("accurate"),
                terms: declaration.has("terms"),
              }),
            () => {
              try {
                submitted.current = true;
                sessionStorage.removeItem(key);
              } catch {
                /* Storage is optional. */
              }
              router.refresh();
              return "Application submitted.";
            },
          );
        }
      }}
    >
      <h2 className="section-heading">Recruiter application</h2>
      <ol
        aria-label="Application progress"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {["Professional", "Company", "Recruitment", "Review"].map(
          (label, i) => (
            <li
              key={label}
              aria-current={i === step ? "step" : undefined}
              className={
                "border-b-2 py-2 text-sm " +
                (i === step
                  ? "border-accent font-semibold"
                  : "border-line text-foreground-muted")
              }
            >
              {i + 1}. {label}
            </li>
          ),
        )}
      </ol>
      <fieldset
        disabled={!ready || operation.busy}
        className="min-w-0 space-y-4"
      >
        {group ? (
          <section className="ui-card space-y-3 p-4 sm:p-5">
            <h3 ref={heading} tabIndex={-1} className="section-heading">
              {group.name}
            </h3>
            <p className="text-sm text-foreground-muted">
              All fields are required unless marked optional.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {step === 0 && (
                <label className="text-sm">
                  Verified account email
                  <input readOnly className="form-control mt-1" value={email} />
                </label>
              )}
              {group.fields.map((field) => {
                const props = {
                  name: field,
                  required: field !== "contact",
                  className: "form-control mt-1",
                  value: values[field] ?? "",
                  onChange: (
                    e: React.ChangeEvent<
                      HTMLInputElement | HTMLTextAreaElement
                    >,
                  ) => setValues({ ...values, [field]: e.target.value }),
                  "aria-invalid": Boolean(errors[field]),
                  "aria-describedby": errors[field]
                    ? field + "-error"
                    : undefined,
                };
                return (
                  <label key={field} className="min-w-0 text-sm">
                    {labels[field]}
                    {["requirements", "motivation", "roles"].includes(field) ? (
                      <textarea {...props} rows={3} />
                    ) : (
                      <input
                        {...props}
                        type={
                          ["linkedin", "website", "companyLinkedin"].includes(
                            field,
                          )
                            ? "url"
                            : field === "contact"
                              ? "tel"
                              : "text"
                        }
                      />
                    )}
                    {errors[field] && (
                      <span
                        id={field + "-error"}
                        role="alert"
                        className="mt-1 block text-negative"
                      >
                        {errors[field]}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </section>
        ) : (
          <>
            <h3 ref={heading} tabIndex={-1} className="section-heading">
              Review your application
            </h3>
            <p className="break-words">Verified account email · {email}</p>
            <Information values={values} />
            <section className="ui-card p-5 space-y-3">
              <h3>Declaration and usage terms</h3>
              <p className="text-sm">
                Use candidate information only for legitimate hiring and respect
                each developer’s sharing permissions. Keep invitation tokens and
                candidate records confidential.
              </p>
              <label className="block">
                <input type="checkbox" required name="accurate" /> I confirm
                that this information is accurate.
              </label>
              <label className="block">
                <input type="checkbox" required name="terms" /> I agree to these
                recruiter usage terms.
              </label>
            </section>
          </>
        )}
        {operation.message && (
          <Alert variant={operation.message.error ? "error" : "success"}>
            {operation.message.text}
          </Alert>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          {step > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (
                  group ||
                  !form.current?.querySelector("input:checked") ||
                  window.confirm("Discard your declaration selections?")
                )
                  setStep(step - 1);
              }}
            >
              Back
            </Button>
          )}
          <Button type="submit" loading={operation.busy}>
            {step === 3
              ? "Submit application"
              : step === 2
                ? "Review application"
                : "Continue"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
