"use client";

import { Alert, Button, EmptyState, Skeleton } from "../ui";

export function NotificationFeedback({
  loading,
  error,
  retry,
  empty,
}: {
  loading: boolean;
  error?: string;
  retry: () => void;
  empty?: { title: string; description: string };
}) {
  if (loading)
    return (
      <div className="space-y-2 p-3">
        <Skeleton className="h-13" aria-label="Loading notifications" />
        <Skeleton className="h-13" />
      </div>
    );
  if (error)
    return (
      <div className="p-3">
        <Alert variant="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {error}
            <Button type="button" variant="secondary" size="sm" onClick={retry}>
              Retry
            </Button>
          </div>
        </Alert>
      </div>
    );
  return empty ? <EmptyState className="m-3" {...empty} /> : null;
}
