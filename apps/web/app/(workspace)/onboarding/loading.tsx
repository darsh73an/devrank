import { RouteSkeleton } from "../../../components/nav/RouteSkeleton";
import { PageMain } from "../../../components/ui/PageLayout";

export default function Loading() {
  return (
    <PageMain className="max-w-3xl">
      <RouteSkeleton label="Loading developer account setup…" />
    </PageMain>
  );
}
