export default function ScorecardNotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-xl space-y-2 px-4 py-8"
    >
      <h1 className="text-2xl">Scorecard unavailable</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        This link may have expired or been revoked.
      </p>
    </main>
  );
}
