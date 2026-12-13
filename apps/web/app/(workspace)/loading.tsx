import { Card, CardContent, Skeleton } from "../../components/ui";

export default function Loading() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="workspace-container py-8"
      aria-busy="true"
      data-route-loading=""
    >
      <Card className="max-w-2xl">
        <CardContent className="space-y-3">
          <p role="status" className="text-sm text-foreground-muted">
            Loading your workspace…
          </p>
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    </main>
  );
}
