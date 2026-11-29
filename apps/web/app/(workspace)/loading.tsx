import { Skeleton } from "../../components/ui";

export default function Loading() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
    >
      <Skeleton
        className="h-20 w-full max-w-2xl"
        aria-label="Loading your workspace"
      />
    </main>
  );
}
