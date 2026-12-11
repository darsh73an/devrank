export default function ScorecardNotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-[55vh] max-w-xl px-4 py-8 sm:px-6"
    >
      <div className="ui-card page-heading p-5">
        <h1>Scorecard unavailable</h1>
        <p className="text-sm text-foreground-muted">
          This link may have expired or been revoked.
        </p>
      </div>
    </main>
  );
}
