import type { ComponentProps } from "react";
import { Badge } from "./Badge";
import { Icon, type IconName } from "./Icon";

const styles: Record<
  string,
  [ComponentProps<typeof Badge>["variant"], IconName]
> = {
  verified: ["success", "shield"],
  unverified: ["warning", "info"],
  connected: ["success", "git"],
  disconnected: ["default", "git"],
  pending: ["warning", "clock"],
  processing: ["info", "clock"],
  completed: ["success", "check"],
  failed: ["danger", "alert"],
  approved: ["success", "check"],
  rejected: ["danger", "alert"],
  open: ["info", "inbox"],
  inprogress: ["info", "clock"],
  resolved: ["success", "check"],
  closed: ["default", "lock"],
};

export function StatusBadge({
  status,
  label = status,
}: {
  status: string;
  label?: string;
}) {
  const [variant, icon] = styles[status.toLowerCase()] ?? ["default", "info"];
  return (
    <Badge variant={variant} className="gap-1">
      <Icon name={icon} className="size-3 shrink-0" />
      {label}
    </Badge>
  );
}
