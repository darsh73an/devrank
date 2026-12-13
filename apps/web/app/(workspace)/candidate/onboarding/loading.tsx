import { Card, CardContent, Skeleton } from "../../../../components/ui";

export default function Loading() {
  return (
    <section
      className="max-w-3xl space-y-4"
      aria-busy="true"
      data-route-loading=""
    >
      <header className="page-heading">
        <h1>Evaluation setup</h1>
      </header>
      <Card>
        <CardContent className="space-y-3">
          <p role="status" className="text-sm">
            Loading saved progress…
          </p>
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-12 w-full" />
        </CardContent>
      </Card>
    </section>
  );
}
