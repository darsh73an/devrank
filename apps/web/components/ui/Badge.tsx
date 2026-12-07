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
  default: "bg-surface-muted text-foreground",
  success: "bg-positive-subtle text-positive",
  warning: "bg-caution-subtle text-caution",
  danger: "bg-negative-subtle text-negative",
  info: "bg-informational-subtle text-informational",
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
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        variantStyles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
