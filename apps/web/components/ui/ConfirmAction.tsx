"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { Button } from "./Button";
import { Alert } from "./Alert";

type Result = { error: string } | { data: unknown } | undefined;
type Props = Omit<ComponentProps<typeof Button>, "onClick"> & {
  consequence?: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  title: string;
  run: () => Promise<Result>;
};

export function ConfirmAction({
  consequence,
  confirmLabel = "Confirm",
  confirmVariant = "danger",
  title,
  run,
  children,
  ...button
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) dialog.current?.showModal?.();
  }, [open]);
  async function submit() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await run();
      if (result && "data" in result) {
        dialog.current?.close?.();
        setOpen(false);
      } else
        setError(
          result?.error ?? "The request could not be completed. Try again.",
        );
    } catch {
      setError("The request could not be completed. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        {...button}
        type="button"
        disabled={button.disabled || busy}
        loading={button.loading || (!open && busy)}
        aria-haspopup={consequence ? "dialog" : undefined}
        onClick={() => {
          setError("");
          if (consequence) setOpen(true);
          else void submit();
        }}
      >
        {children}
      </Button>
      {open && (
        <dialog
          ref={dialog}
          aria-labelledby={id}
          aria-describedby={id + "-description"}
          onCancel={(e) => {
            if (lock.current) e.preventDefault();
          }}
          onClose={() => setOpen(false)}
          className="m-auto w-[calc(100%-2rem)] max-w-sm space-y-3 rounded-2xl border border-line bg-surface p-6 text-foreground shadow-[var(--shadow-raised)] backdrop:bg-scrim/60"
        >
          <h3 id={id} className="text-base font-semibold">
            {title}
          </h3>
          <p id={id + "-description"} className="text-sm text-foreground-muted">
            {consequence}
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              autoFocus
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                dialog.current?.close?.();
                setOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={confirmVariant}
              loading={busy}
              onClick={() => void submit()}
            >
              {confirmLabel}
            </Button>
          </div>
        </dialog>
      )}
    </>
  );
}
