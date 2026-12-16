import { RouteSkeleton } from "../../../components/nav/RouteSkeleton";
export default function Loading() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-[55vh] max-w-3xl px-4 py-8 sm:px-6"
    >
      <RouteSkeleton label="Loading shared scorecard…" />
    </main>
  );
}
