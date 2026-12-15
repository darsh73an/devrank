"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";

type Tone = "success" | "error" | "warning" | "info" | "loading";
type Notice = { key: string; tone: Tone; message: string };
const eventName = "devrank:toast";
const presentation: Record<Tone, [string, IconName, string]> = {
  success: ["Success", "check", "text-positive"],
  error: ["Error", "alert", "text-negative"],
  warning: ["Warning", "alert", "text-caution"],
  info: ["Information", "info", "text-informational"],
  loading: ["In progress", "clock", "text-foreground-muted"],
};

export function notify(tone: Tone, message: string, key = tone + message) {
  window.dispatchEvent(
    new CustomEvent(eventName, { detail: { key, tone, message } }),
  );
  return () =>
    window.dispatchEvent(new CustomEvent(eventName, { detail: { key } }));
}

function ToastItem({
  notice,
  dismiss,
}: {
  notice: Notice;
  dismiss: (key: string) => void;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (hover || focus || notice.tone === "loading") return;
    const timer = window.setTimeout(
      () => dismiss(notice.key),
      notice.tone === "error" ? 8000 : 5000,
    );
    return () => window.clearTimeout(timer);
  }, [hover, focus, notice, dismiss]);
  const [label, icon, color] = presentation[notice.tone];
  return (
    <li
      className="toast-item ui-card flex items-start gap-2 p-3 text-sm"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      <Icon name={icon} className={"mt-0.5 shrink-0 " + color} />
      <span
        className="min-w-0 flex-1 break-words"
        role={notice.tone === "error" ? "alert" : "status"}
      >
        <strong className={"block text-xs " + color}>{label}</strong>
        {notice.message}
      </span>
      <button
        type="button"
        className="grid size-8 shrink-0 place-items-center rounded hover:bg-surface-muted"
        aria-label="Dismiss notification"
        onClick={() => dismiss(notice.key)}
      >
        ×
      </button>
    </li>
  );
}

export function ToastRegion() {
  const [items, setItems] = useState<Notice[]>([]);
  const dismiss = useCallback(
    (key: string) =>
      setItems((previous) => previous.filter((item) => item.key !== key)),
    [],
  );
  useEffect(() => {
    function receive(e: Event) {
      const item = (e as CustomEvent<Notice>).detail;
      setItems((previous) => {
        const others = previous.filter((n) => n.key !== item.key);
        if (!item.message) return others;
        if (
          previous.some(
            (n) =>
              n.key === item.key &&
              n.message === item.message &&
              n.tone === item.tone,
          )
        )
          return previous;
        return [...others, item];
      });
    }
    window.addEventListener(eventName, receive);
    return () => window.removeEventListener(eventName, receive);
  }, []);
  return (
    <ol aria-label="Notifications" className="toast-region">
      {items.map((item) => (
        <ToastItem key={item.key} notice={item} dismiss={dismiss} />
      ))}
    </ol>
  );
}
