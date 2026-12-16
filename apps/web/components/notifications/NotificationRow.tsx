"use client";

import { clsx } from "clsx";
import type { Notification, NotificationCategory } from "@devrank/contracts";
import Link from "../nav/GuardedLink";
import { Icon, type IconName } from "../ui/Icon";

export const categories = {
  evaluation: { label: "Evaluations", icon: "chart" },
  verification: { label: "Verification", icon: "shield" },
  application: { label: "Recruiter applications", icon: "file" },
  recruitment: { label: "Recruitment", icon: "briefcase" },
  support: { label: "Support", icon: "inbox" },
  operations: { label: "Operations", icon: "alert" },
} satisfies Record<NotificationCategory, { label: string; icon: IconName }>;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const timestamp = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

function relativeTime(value: string) {
  const seconds = Math.max(0, (Date.now() - Date.parse(value)) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600)
    return relative.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86400)
    return relative.format(-Math.floor(seconds / 3600), "hour");
  return relative.format(-Math.floor(seconds / 86400), "day");
}

export function NotificationRow({
  item,
  onOpen,
  compact,
  children,
}: {
  item: Notification;
  onOpen: (item: Notification) => void;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const category = categories[item.category];
  return (
    <li
      className={clsx(
        "flex items-center gap-1 border-s-2 border-s-transparent",
        !item.readAt && "border-s-accent",
        !item.readAt && "bg-surface-muted",
      )}
      data-unread={!item.readAt}
    >
      <Link
        href={item.destination}
        prefetch={false}
        onNavigate={() => onOpen(item)}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) onOpen(item);
        }}
        onAuxClick={(event) => {
          if (event.button === 1) onOpen(item);
        }}
        className={clsx(
          "flex min-w-0 flex-1 items-start gap-2 rounded-md text-start hover:bg-surface-muted focus-visible:-outline-offset-2 sm:gap-3",
          compact ? "p-2.5" : "p-3",
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-md border border-line bg-surface text-foreground-muted">
          <Icon name={category.icon} />
        </span>
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block break-words text-sm font-semibold">
            {item.title}
          </span>
          <span className="block break-words text-sm leading-snug text-foreground-muted">
            {item.message}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-foreground-muted">
            <span className="font-medium">{category.label}</span>
            <span aria-hidden="true">·</span>
            <time
              dateTime={item.createdAt}
              title={timestamp.format(new Date(item.createdAt))}
            >
              {relativeTime(item.createdAt)}
            </time>
          </span>
        </span>
        <span
          className={clsx(
            "mt-1.5 size-2 shrink-0 rounded-full",
            !item.readAt && "bg-accent",
          )}
        >
          <span className="sr-only">{item.readAt ? "Read" : "Unread"}</span>
        </span>
      </Link>
      {children}
    </li>
  );
}
