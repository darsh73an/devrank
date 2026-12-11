import React from "react";
import { clsx } from "clsx";

interface SkeletonProps {
  className?: string;
  "aria-label"?: string;
}

export function Skeleton({ className, "aria-label": label }: SkeletonProps) {
  return (
    <div
      role="status"
      aria-label={label ?? "Loading…"}
      className={clsx(
        "motion-safe:animate-pulse rounded-md bg-surface-muted",
        className,
      )}
    />
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div role="status" aria-label="Loading content…" className="space-y-2">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className={clsx("h-4", i === lines - 1 ? "w-3/4" : "w-full")}
        />
      ))}
    </div>
  );
}
