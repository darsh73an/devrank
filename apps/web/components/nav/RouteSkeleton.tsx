import { Skeleton } from "../ui";

export function RouteSkeleton({ label }: { label: string }) {
  return (
    <section aria-busy="true" data-route-loading="" className="space-y-4">
      <p role="status" className="text-sm text-foreground-muted">
        {label}
      </p>
      <div aria-hidden="true" className="ui-card space-y-4 p-5">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </section>
  );
}
