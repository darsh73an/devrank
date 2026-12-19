"use client";

import { NotificationActionResponseSchema } from "@devrank/contracts";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

const apiPath = "/api/notifications";
export const notificationsPath = "/notifications";
export const notificationPreferencesPath = "/settings/notifications";

type MutationResult = { data: { changed: number } } | { error: string };
type Mutation = (
  method: "PATCH" | "DELETE",
  action: string,
) => Promise<MutationResult>;
const Changes = createContext<{
  unreadCount?: number;
  setUnreadCount: (value: number | undefined) => void;
  revision: number;
  busy: boolean;
  mutate: Mutation;
} | null>(null);

async function query<T>(
  path: string,
  schema: { parse: (value: unknown) => { data: T } },
  init?: RequestInit,
) {
  const response = await fetch(apiPath + path, { ...init, cache: "no-store" });
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "Sign in again to view or update notifications."
        : response.status === 429
          ? "Too many requests. Try again in a minute."
          : "Notifications are temporarily unavailable.",
    );
  }
  return schema.parse(await response.json()).data;
}

export function NotificationChanges({ children }: { children: ReactNode }) {
  const [unreadCount, setUnreadCount] = useState<number>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const mutation = useRef(false);
  const mutate = useCallback<Mutation>(async (method, action) => {
    if (mutation.current)
      return { error: "A notification update is already in progress." };
    mutation.current = true;
    setBusy(true);
    try {
      const data = await query(action, NotificationActionResponseSchema, {
        method,
        keepalive: true,
        signal: AbortSignal.timeout(20_000),
      });
      setRevision((value) => value + 1);
      return { data };
    } catch (error) {
      return {
        error:
          error instanceof Error && error.message.startsWith("Sign in")
            ? error.message
            : "Could not update notifications. Try again.",
      };
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }, []);
  return (
    <Changes.Provider
      value={{ revision, busy, mutate, unreadCount, setUnreadCount }}
    >
      {children}
    </Changes.Provider>
  );
}

export function useNotificationChanges() {
  const changes = useContext(Changes);
  if (!changes) throw new Error("NotificationChanges provider is required");
  return changes;
}

type Resource<T> = { path: string; data?: T; error?: string };

export function useNotificationResource<T>(
  path: string,
  schema: { parse: (value: unknown) => { data: T } },
  { active = true, poll = false } = {},
) {
  const { revision } = useNotificationChanges();
  const [resource, setResource] = useState<Resource<T>>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let pending = false;
    let lastStart = 0;

    async function refresh() {
      if (controller.signal.aborted || pending || document.hidden) return;
      window.clearTimeout(timer);
      pending = true;
      lastStart = Date.now();
      let delay = 60_000;
      try {
        const data = await query(path, schema, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(20_000),
          ]),
        });
        if (!controller.signal.aborted) setResource({ path, data });
      } catch (error) {
        delay *= 2;
        if (!controller.signal.aborted) {
          const message =
            error instanceof Error && error.message.startsWith("Sign in")
              ? error.message
              : "Could not load notifications.";
          setResource((previous) => ({
            path,
            data:
              message.startsWith("Sign in") || previous?.path !== path
                ? undefined
                : previous.data,
            error: message,
          }));
        }
      } finally {
        pending = false;
        if (!controller.signal.aborted && !document.hidden && poll)
          timer = window.setTimeout(refresh, delay);
      }
    }
    function focus() {
      if (document.hidden) {
        window.clearTimeout(timer);
        return;
      }
      const remaining = 15_000 - (Date.now() - lastStart);
      if (remaining <= 0) void refresh();
      else if (poll && !pending) {
        window.clearTimeout(timer);
        timer = window.setTimeout(refresh, remaining);
      }
    }

    void refresh();
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [active, path, poll, reload, revision, schema]);

  const current = resource?.path === path ? resource : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: !current,
    retry: () => setReload((value) => value + 1),
  };
}
