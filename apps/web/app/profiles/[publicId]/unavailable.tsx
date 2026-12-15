export function ProfileUnavailable({
  temporary = false,
}: {
  temporary?: boolean;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-[55vh] max-w-3xl px-4 py-8 sm:px-6"
    >
      <div className="ui-card space-y-2 p-5">
        <h1 className="text-xl font-semibold">
          Professional profile unavailable
        </h1>
        <p className="text-sm text-foreground-muted">
          {temporary
            ? "DevRank could not load this profile. Reload the page to try again."
            : "This link is invalid or the profile is no longer shared."}
        </p>
      </div>
    </main>
  );
}
