"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useId, useRef, useState } from "react";
import {
  NotificationCountResponseSchema,
  NotificationListResponseSchema,
  type Notification,
} from "@devrank/contracts";
import {
  notificationsPath,
  useNotificationChanges,
  useNotificationResource,
} from "../../lib/notifications";
import Link from "../nav/GuardedLink";
import { Button } from "../ui";
import { Icon } from "../ui/Icon";
import { Tooltip } from "../ui/Tooltip";
import { notify } from "../ui/Toast";
import { NotificationRow } from "./NotificationRow";
import { NotificationFeedback } from "./NotificationFeedback";

export function NotificationBell() {
  const { userId, sessionId } = useAuth();
  return userId && sessionId ? <Bell key={sessionId} /> : null;
}

function Bell() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const count = useNotificationResource(
    "/unread-count",
    NotificationCountResponseSchema,
    { poll: true },
  );
  const recent = useNotificationResource(
    "?limit=5",
    NotificationListResponseSchema,
    { active: open, poll: true },
  );
  const unread = count.data?.unreadCount;
  const { busy, mutate } = useNotificationChanges();

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function navigate(item?: Notification) {
    setOpen(false);
    if (item && !item.readAt) {
      void mutate("PATCH", "/" + item.id + "/read").then((result) => {
        if ("error" in result) notify("error", result.error);
      });
    }
  }

  return (
    <div
      className="sm:relative"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Tooltip focusable={false} text="Notifications">
        <button
          ref={trigger}
          type="button"
          aria-label={
            unread ? `Notifications (${unread} unread)` : "Notifications"
          }
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="relative grid size-9 place-items-center rounded-md border border-line bg-surface text-foreground-muted transition-colors hover:bg-surface-muted aria-expanded:border-accent aria-expanded:text-foreground"
        >
          <Icon name="bell" className="size-[18px]" />
          {!!unread && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 min-w-4 rounded-full border border-surface bg-accent px-0.5 text-center text-[10px] leading-[14px] font-semibold text-accent-foreground"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </Tooltip>
      <section
        id={id}
        aria-labelledby={id + "-title"}
        inert={!open}
        data-open={open}
        className="notification-popover"
      >
        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-line px-3 py-2">
          <h2 id={id + "-title"} className="text-sm font-semibold">
            Notifications
          </h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={
              busy ||
              !(unread || recent.data?.items.some((item) => !item.readAt))
            }
            onClick={() => {
              trigger.current?.focus();
              void mutate("PATCH", "/read-all").then((result) => {
                if ("error" in result) notify("error", result.error);
                else notify("success", "All notifications marked as read.");
              });
            }}
          >
            Mark all as read
          </Button>
        </div>
        <NotificationFeedback
          {...recent}
          empty={
            recent.data?.items.length === 0
              ? {
                  title: "You’re all caught up",
                  description: "New updates will appear here.",
                }
              : undefined
          }
        />
        {!!recent.data?.items.length && (
          <ul className="divide-y divide-line">
            {recent.data.items.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                onOpen={navigate}
                compact
              />
            ))}
          </ul>
        )}
        <Link
          href={notificationsPath}
          className="block border-t border-line p-3 text-center text-sm font-semibold text-accent hover:bg-surface-muted focus-visible:-outline-offset-2"
          onNavigate={() => navigate()}
        >
          View all notifications
        </Link>
      </section>
    </div>
  );
}
