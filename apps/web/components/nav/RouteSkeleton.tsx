import { Skeleton } from "../ui";

export function RouteSkeleton({ label }: { label: string }) {
  return (
    <section aria-busy="true" data-route-loading="" className="space-y-4">
      <p role="status" className="text-sm text-foreground-muted">
        {label}
      </p>
      <div aria-hidden="true" className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <div className="ui-card space-y-4 p-5">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <div className="ui-card space-y-3 p-5">
          <Skeleton className="size-8" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </section>
  );
}
