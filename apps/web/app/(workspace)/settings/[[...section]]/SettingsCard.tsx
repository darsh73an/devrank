import type { ReactNode } from "react";

export function SettingsCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="ui-card min-w-0 space-y-3 p-3 [overflow-wrap:anywhere] sm:p-5">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </div>
  );
}
