import { labels, sections } from "./fields";
export function Information({
  values,
}: {
  values: Partial<Record<keyof typeof labels, string>>;
}) {
  return (
    <div className="space-y-4">
      {sections.map((group) => (
        <section key={group.name} className="ui-card p-4">
          <h3 className="mb-3 font-semibold">{group.name}</h3>
          <dl className="grid gap-3 sm:grid-cols-2">
            {group.fields.map((key) => (
              <div key={key} className="min-w-0">
                <dt className="text-sm text-foreground-muted">{labels[key]}</dt>
                <dd className="break-words whitespace-pre-wrap">
                  {values[key] || "—"}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
