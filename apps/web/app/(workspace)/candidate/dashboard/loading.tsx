import { Card, CardContent, Skeleton } from "../../../../components/ui";

export default function Loading() {
  return (
    <section className="space-y-4" aria-busy="true" data-route-loading="">
      <header className="page-heading">
        <h1>Candidate dashboard</h1>
      </header>
      <Card>
        <CardContent className="space-y-3">
          <p role="status" className="text-sm">
            Loading your assessment and evaluation status…
          </p>
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-12 w-full" />
        </CardContent>
      </Card>
    </section>
  );
}
