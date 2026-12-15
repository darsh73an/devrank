import { RouteSkeleton } from "../../../../components/nav/RouteSkeleton";

export default function Loading() {
  return (
    <main id="main-content" className="site-container max-w-6xl py-6 sm:py-9">
      <RouteSkeleton label="Loading account settings…" />
    </main>
  );
}
