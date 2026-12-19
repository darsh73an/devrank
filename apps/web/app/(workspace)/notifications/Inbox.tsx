"use client";

import {
  PageHeader,
  PageMain,
  Toolbar,
} from "../../../components/ui/PageLayout";
import { useEffect, useRef, useState } from "react";
import {
  NotificationCategorySchema,
  NotificationListResponseSchema,
  type Notification,
  type NotificationCategory,
} from "@devrank/contracts";
import Link from "../../../components/nav/GuardedLink";
import { NotificationFeedback } from "../../../components/notifications/NotificationFeedback";
import {
  categories,
  NotificationRow,
} from "../../../components/notifications/NotificationRow";
import { Button } from "../../../components/ui";
import { ConfirmAction } from "../../../components/ui/ConfirmAction";
import { Icon } from "../../../components/ui/Icon";
import { notify } from "../../../components/ui/Toast";
import { Tooltip } from "../../../components/ui/Tooltip";
import {
  notificationPreferencesPath,
  useNotificationChanges,
  useNotificationResource,
} from "../../../lib/notifications";

const pageSize = "15";

export function Inbox() {
  const [status, setStatus] = useState<"all" | "unread">("all");
  const [category, setCategory] = useState<NotificationCategory>();
  const [cursors, setCursors] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const cursor = cursors.at(-1);
  const params = new URLSearchParams({
    status,
    limit: pageSize,
    ...(category && { category }),
    ...(cursor && { cursor }),
  });
  const items = useNotificationResource(
    "?" + params,
    NotificationListResponseSchema,
    { poll: !cursor },
  );
  const { busy, mutate, unreadCount } = useNotificationChanges();

  useEffect(() => {
    if (!items.error && items.data?.items.length === 0 && cursor)
      setCursors((previous) => previous.slice(0, -1));
  }, [items.data, items.error, cursor]);

  function markRead(item: Notification, opened = false) {
    if (item.readAt) return;
    void mutate("PATCH", "/" + item.id + "/read").then((result) => {
      if ("error" in result) notify("error", result.error);
      else if (!opened) {
        notify("success", "Notification marked as read.");
        heading.current?.focus();
      }
    });
  }

  return (
    <PageMain className="space-y-4">
      <PageHeader
        title="Notifications"
        description="Review updates from your DevRank account and workspace."
        headingRef={heading}
        actions={
          <Link
            href={notificationPreferencesPath}
            className="action action-secondary"
          >
            <Icon name="sliders" /> Notification preferences
          </Link>
        }
      />
      <section aria-label="Notification inbox" className="ui-card">
        <Toolbar className="justify-between border-b border-line p-3">
          <div
            className="flex shrink-0 gap-1 rounded-lg bg-surface-muted p-0.5"
            role="group"
            aria-label="Read status"
          >
            {(["all", "unread"] as const).map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={status === value ? "primary" : "ghost"}
                aria-pressed={status === value}
                onClick={() => {
                  if (status !== value) {
                    setStatus(value);
                    setCursors([]);
                  }
                }}
              >
                {value === "all" ? "All" : "Unread"}
              </Button>
            ))}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              className="min-h-10 max-w-full rounded-md border border-control bg-surface px-2 text-sm"
              value={category ?? ""}
              onChange={(event) => {
                setCategory(
                  NotificationCategorySchema.safeParse(event.target.value).data,
                );
                setCursors([]);
              }}
            >
              <option value="">All categories</option>
              {NotificationCategorySchema.options.map((value) => (
                <option key={value} value={value}>
                  {categories[value].label}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy || unreadCount === 0}
              onClick={() => {
                void mutate("PATCH", "/read-all").then((result) => {
                  if ("error" in result) notify("error", result.error);
                  else
                    notify(
                      "success",
                      result.data.changed
                        ? "All notifications marked as read."
                        : "You’re all caught up.",
                    );
                });
              }}
            >
              <Icon name="check" />
              Mark all as read
            </Button>
          </div>
        </Toolbar>
        <NotificationFeedback
          {...items}
          empty={
            items.data?.items.length === 0
              ? {
                  title:
                    status === "unread"
                      ? "No unread notifications"
                      : "No notifications",
                  description: category
                    ? "Try choosing another category."
                    : status === "unread"
                      ? "You’re all caught up."
                      : "Your DevRank updates will appear here.",
                }
              : undefined
          }
        />
        {!!items.data?.items.length && (
          <ul aria-label="Notifications" className="divide-y divide-line">
            {items.data.items.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                onOpen={(value) => markRead(value, true)}
              >
                <div className="flex shrink-0 flex-col gap-0.5 pr-1.5 sm:flex-row sm:gap-1 sm:pr-3">
                  {!item.readAt && (
                    <Tooltip text="Mark as read" focusable={false}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-10 min-w-10 px-2"
                        aria-label={"Mark as read: " + item.title}
                        disabled={busy}
                        onClick={() => markRead(item)}
                      >
                        <Icon name="check" />
                      </Button>
                    </Tooltip>
                  )}
                  <ConfirmAction
                    variant="ghost"
                    size="sm"
                    className="min-h-10 min-w-10 px-2 text-foreground-muted"
                    aria-label={"Delete: " + item.title}
                    disabled={busy}
                    title="Delete notification?"
                    consequence="This removes the notification from your inbox."
                    confirmLabel="Delete"
                    run={async () => {
                      const result = await mutate("DELETE", "/" + item.id);
                      if ("data" in result)
                        notify("success", "Notification deleted.");
                      return result;
                    }}
                  >
                    <Icon name="trash" />
                  </ConfirmAction>
                </div>
              </NotificationRow>
            ))}
          </ul>
        )}
        {(cursor || items.data?.nextCursor) && (
          <nav
            aria-label="Notification pages"
            className="flex items-center justify-between gap-2 border-t border-line p-3"
          >
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!cursor}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              Previous
            </Button>
            <span className="text-xs text-foreground-muted">
              Page {cursors.length + 1}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!items.data?.nextCursor}
              onClick={() => {
                if (items.data?.nextCursor)
                  setCursors([...cursors, items.data.nextCursor]);
              }}
            >
              Next
            </Button>
          </nav>
        )}
      </section>
    </PageMain>
  );
}
