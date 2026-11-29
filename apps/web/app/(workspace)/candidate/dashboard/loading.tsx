import { Card, CardContent, Skeleton } from "../../../../components/ui";

export default function Loading() {
  return (
    <section className="space-y-4" aria-busy="true">
      <h1 className="text-2xl">Candidate dashboard</h1>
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
