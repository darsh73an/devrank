"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Alert, Button } from "../../../../components/ui";
import type { ActionResult } from "../../../../lib/authenticated-action";
import { useFormChanges } from "../../../../lib/unsaved";
import { useOperation } from "../../../../lib/use-operation";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "url" | "date" | "number" | "checkbox";
  value?: string | number | boolean | null;
  options?: [string, string][];
  maxLength?: number;
  hint?: string;
  required?: boolean;
  disabledBy?: string;
};

export type ProfileDraft = Record<string, string | boolean>;

export type Validation =
  | { success: true; data: unknown }
  | {
      success: false;
      error: {
        issues: readonly { path: readonly PropertyKey[]; message: string }[];
      };
    };

export function ProfileForm({
  fields,
  label,
  validate,
  save,
  close,
  focusField,
  onSaving,
  footer,
  draft,
  onDraft,
}: {
  fields: Field[];
  label: string;
  validate: (form: FormData) => Validation;
  save: (input: unknown) => Promise<ActionResult<boolean>>;
  close: () => void;
  focusField?: string;
  onSaving: (busy: boolean) => void;
  footer?: ReactNode;
  draft?: ProfileDraft;
  onDraft?: (draft?: ProfileDraft) => void;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const changes = useFormChanges();
  const { ref } = changes;
  const setForm = useCallback(
    (node: HTMLFormElement | null) => {
      form.current = node;
      ref(node);
    },
    [ref],
  );
  const operation = useOperation();
  const locked = useRef(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      Object.entries(draft ?? {}).filter(
        (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
      ),
    ),
  );

  const initialDraft = useRef(draft);
  useEffect(() => {
    for (const [name, value] of Object.entries(initialDraft.current ?? {})) {
      const field = form.current?.elements.namedItem(name);
      if (field instanceof HTMLInputElement && typeof value === "boolean")
        field.checked = value;
      else if (
        typeof value === "string" &&
        (field instanceof HTMLInputElement ||
          field instanceof HTMLTextAreaElement ||
          field instanceof HTMLSelectElement)
      )
        field.value = value;
    }
  }, []);

  function rememberDraft() {
    if (!changes.isDirty()) {
      onDraft?.();
      return;
    }
    const values: ProfileDraft = {};
    for (const field of form.current?.elements ?? []) {
      if (field instanceof HTMLInputElement && field.type === "checkbox")
        values[field.name] = field.checked;
      else if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement ||
        field instanceof HTMLSelectElement
      )
        values[field.name] = field.value;
    }
    onDraft?.(values);
  }

  useEffect(() => {
    const target = focusField && form.current?.elements.namedItem(focusField);
    if (target instanceof HTMLElement) target.focus();
    else
      form.current
        ?.querySelector<HTMLElement>("input,textarea,select")
        ?.focus();
  }, [focusField]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    if (!changes.isDirty()) {
      close();
      return;
    }
    const parsed = validate(new FormData(event.currentTarget));
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const name = String(issue.path[0] ?? "");
        next[name] ??= issue.message;
      }
      setErrors(next);
      const first = fields.find(({ name }) => next[name]);
      const control =
        first && event.currentTarget.elements.namedItem(first.name);
      if (control instanceof HTMLElement) control.focus();
      return;
    }
    setErrors({});
    locked.current = true;
    onSaving(true);
    try {
      await operation.execute(
        () => save(parsed.data),
        () => {
          changes.markSaved();
          close();
          return "Profile updated.";
        },
      );
    } finally {
      onSaving(false);
      locked.current = false;
    }
  }

  return (
    <form
      ref={setForm}
      noValidate
      aria-label={label}
      onChange={rememberDraft}
      onSubmit={(event) => void submit(event)}
      className="space-y-3 rounded-lg border border-line bg-surface-muted/40 p-3"
    >
      <fieldset
        disabled={operation.busy}
        className="grid min-w-0 gap-3 sm:grid-cols-2"
      >
        {fields.map(
          ({
            name,
            label,
            type,
            value,
            options,
            maxLength,
            hint,
            required,
            disabledBy,
          }) => {
            const fieldId = `${id}-${name}`;
            const initial =
              typeof value === "boolean" || value == null ? "" : String(value);
            const disabled = disabledBy
              ? (checks[disabledBy] ??
                !!fields.find((field) => field.name === disabledBy)?.value)
              : false;
            const counter =
              type === "textarea" && maxLength
                ? `${counts[name] ?? String(initialDraft.current?.[name] ?? initial).length}/${maxLength} characters`
                : undefined;
            const control = {
              id: fieldId,
              name,
              disabled,
              required,
              "aria-invalid": !!errors[name] || undefined,
              "aria-describedby":
                [
                  hint || counter ? fieldId + "-help" : "",
                  errors[name] ? fieldId + "-error" : "",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined,
              onChange: (
                event: React.ChangeEvent<
                  HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
                >,
              ) => {
                setErrors((previous) => ({ ...previous, [name]: "", "": "" }));
                operation.setMessage(undefined);
                if (type === "textarea")
                  setCounts((previous) => ({
                    ...previous,
                    [name]: event.target.value.length,
                  }));
                if (
                  event.target instanceof HTMLInputElement &&
                  type === "checkbox"
                ) {
                  const checked = event.target.checked;
                  setChecks((previous) => ({ ...previous, [name]: checked }));
                  if (checked) {
                    const date = fields.find(
                      (field) => field.disabledBy === name,
                    );
                    if (date)
                      setErrors((previous) => ({
                        ...previous,
                        [date.name]: "",
                      }));
                  }
                }
              },
            };
            if (type === "checkbox")
              return (
                <label
                  key={name}
                  className="flex items-center gap-2 text-sm sm:col-span-2"
                >
                  <input
                    {...control}
                    type="checkbox"
                    defaultChecked={value === true}
                    className="size-4 accent-accent"
                  />{" "}
                  {label}
                </label>
              );
            return (
              <div
                key={name}
                className={
                  type === "textarea" ? "min-w-0 sm:col-span-2" : "min-w-0"
                }
              >
                <label
                  htmlFor={fieldId}
                  className="mb-1 block text-sm font-medium"
                >
                  {label}
                  {required && <span aria-hidden="true"> *</span>}
                </label>
                {type === "textarea" ? (
                  <textarea
                    {...control}
                    rows={4}
                    maxLength={maxLength}
                    defaultValue={initial}
                    className="form-control resize-y"
                  />
                ) : options ? (
                  <select
                    {...control}
                    defaultValue={initial}
                    className="form-control"
                  >
                    {options.map(([key, text]) => (
                      <option key={key} value={key}>
                        {text}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...control}
                    type={type ?? "text"}
                    maxLength={maxLength}
                    defaultValue={initial}
                    className="form-control"
                  />
                )}
                {(hint || counter) && (
                  <p
                    id={fieldId + "-help"}
                    className="mt-1 text-xs text-foreground-muted"
                  >
                    {[hint, counter].filter(Boolean).join(" · ")}
                  </p>
                )}
                {errors[name] && (
                  <p
                    id={fieldId + "-error"}
                    role="alert"
                    className="mt-1 text-sm text-negative"
                  >
                    {errors[name]}
                  </p>
                )}
              </div>
            );
          },
        )}
      </fieldset>
      {errors[""] && <Alert variant="error">{errors[""]}</Alert>}
      {operation.message?.error && (
        <Alert variant="error">{operation.message.text}</Alert>
      )}
      {footer}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={operation.busy}>
          Save
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={operation.busy}
          onClick={close}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
