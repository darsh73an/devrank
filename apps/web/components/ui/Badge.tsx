import React from "react";
import { clsx } from "clsx";

type BadgeVariant = "default" | "success" | "warning" | "danger" | "info";

interface BadgeProps {
  variant?: BadgeVariant;
  className?: string;
  title?: string;
  children: React.ReactNode;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: "border-line bg-surface-muted text-foreground-muted",
  success: "border-positive-line bg-positive-subtle text-positive",
  warning: "border-caution-line bg-caution-subtle text-caution",
  danger: "border-negative-line bg-negative-subtle text-negative",
  info: "border-informational-line bg-informational-subtle text-informational",
};

export function Badge({
  variant = "default",
  className,
  title,
  children,
}: BadgeProps) {
  return (
    <span
      title={title}
      className={clsx(
        "inline-flex max-w-full items-center rounded-md border px-1.5 py-0.5 text-xs font-medium",
        variantStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
