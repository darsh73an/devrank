"use client";

import { useState } from "react";
import type {
  NotificationEvent,
  NotificationPreferences,
} from "@devrank/contracts";
import { Alert, Button } from "../../../../components/ui";
import { Icon, type IconName } from "../../../../components/ui/Icon";
import { useTheme } from "../../../../lib/theme";
import { useOperation } from "../../../../lib/use-operation";
import { useUnsavedChanges } from "../../../../lib/unsaved";
import { SettingsCard } from "./SettingsCard";
import { saveNotificationPreferences } from "./actions";

const events = {
  evaluationCompleted: [
    "Evaluation completion",
    "An evaluation finishes and your results are ready.",
  ],
  evaluationFailed: [
    "Evaluation failure",
    "An evaluation could not finish and may need attention.",
  ],
  recruiterApplicationUpdates: [
    "Recruiter application updates",
    "There is a decision or next step on your recruiter application.",
  ],
  supportTicketReplies: [
    "Support ticket replies",
    "A support ticket you opened gets a reply or changes status. Admins can also receive replies on tickets they manage.",
  ],
  recruitmentActivity: [
    "Recruitment activity",
    "A hiring workflow shares an update with you. Recruiters can receive stage changes in their hiring pipeline.",
  ],
  platformVerificationUpdates: [
    "Platform verification updates",
    "The ownership verification status of a linked platform changes.",
  ],
} satisfies Record<NotificationEvent, [string, string]>;

export function NotificationSettings({
  initial,
  available,
}: {
  initial: NotificationPreferences;
  available: readonly NotificationEvent[];
}) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const operation = useOperation();
  const changed = available.filter((event) => draft[event] !== saved[event]);
  useUnsavedChanges(() => changed.length > 0);
  return (
    <SettingsCard title="Event preferences">
      <p className="text-sm text-foreground-muted">
        Choose which optional updates appear in your notification inbox. These
        preferences are off by default. Your saved choices apply to future
        updates.
      </p>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!changed.length) return;
          const updates = Object.fromEntries(
            changed.map((event) => [event, draft[event]]),
          );
          void operation.execute(
            () => saveNotificationPreferences(updates),
            (preferences) => {
              setSaved(preferences);
              setDraft(preferences);
              return "Notification preferences saved.";
            },
          );
        }}
      >
        <fieldset
          disabled={operation.busy}
          className="divide-y divide-line rounded-md border border-line"
          aria-label="Notification events"
        >
          {available.map((event) => (
            <label
              key={event}
              className="flex cursor-pointer justify-between gap-3 p-3"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {events[event][0]}
                </span>
                <span
                  id={event}
                  className="block text-sm text-foreground-muted"
                >
                  {events[event][1]}
                </span>
              </span>
              <input
                type="checkbox"
                aria-label={events[event][0]}
                aria-describedby={event}
                className="mt-1 size-4 shrink-0 accent-accent"
                checked={draft[event] ?? false}
                onChange={(change) => {
                  setDraft({ ...draft, [event]: change.target.checked });
                  operation.setMessage(undefined);
                }}
              />
            </label>
          ))}
        </fieldset>
        {operation.message && (
          <Alert variant={operation.message.error ? "error" : "success"}>
            {operation.message.text}
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button loading={operation.busy} disabled={!changed.length}>
            Save preferences
          </Button>
          {!!changed.length && (
            <Button
              type="button"
              variant="ghost"
              disabled={operation.busy}
              onClick={() => {
                setDraft(saved);
                operation.setMessage(undefined);
              }}
            >
              Reset unsaved changes
            </Button>
          )}
        </div>
      </form>
    </SettingsCard>
  );
}

const themes = [
  { value: "light", label: "Misty Violet", icon: "sun" },
  { value: "dark", label: "Midnight Bento", icon: "moon" },
  { value: "system", label: "System", icon: "monitor" },
] as const satisfies readonly {
  value: "light" | "dark" | "system";
  label: string;
  icon: IconName;
}[];

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  return (
    <SettingsCard title="Theme preference">
      <p className="text-sm text-foreground-muted">
        System follows your device’s light or dark appearance.
      </p>
      <fieldset aria-label="Theme" className="grid gap-2 sm:grid-cols-3">
        {themes.map(({ value, label, icon }) => (
          <label
            key={value}
            className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md border border-control p-3 has-checked:border-accent has-checked:bg-accent-subtle"
          >
            <input
              type="radio"
              name="appearance-theme"
              className="size-4 shrink-0 accent-accent"
              checked={theme === value}
              onChange={() => setTheme(value)}
            />
            <Icon name={icon} className="shrink-0 text-foreground-muted" />
            <span className="text-sm font-medium">{label}</span>
          </label>
        ))}
      </fieldset>
    </SettingsCard>
  );
}
