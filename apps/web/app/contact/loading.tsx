import { RouteSkeleton } from "../../components/nav/RouteSkeleton";
export default function Loading() {
  return (
    <main id="main-content" className="site-container py-8">
      <RouteSkeleton label="Loading contact and support…" />
    </main>
  );
}
