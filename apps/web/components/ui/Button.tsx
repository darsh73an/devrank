import React from "react";
import { clsx } from "clsx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends React.ComponentPropsWithRef<"button"> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  as?: "button";
}

const variantStyles: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-foreground enabled:hover:bg-accent-hover border border-transparent shadow-[var(--shadow-card)]",
  secondary:
    "bg-surface text-foreground enabled:hover:bg-surface-muted border border-control",
  ghost:
    "bg-transparent text-foreground enabled:hover:bg-surface-muted border border-transparent",
  danger:
    "bg-destructive text-destructive-foreground enabled:hover:bg-destructive-hover border border-transparent",
};

const sizeStyles: Record<Size, string> = {
  sm: "min-h-8 rounded-md px-3 py-1 text-sm",
  md: "min-h-10 rounded-[var(--radius-control)] px-4 py-1.5 text-sm",
  lg: "min-h-11 rounded-lg px-5 py-2 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        "inline-flex min-w-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition-colors",
        "enabled:active:shadow-none focus-visible:outline-accent disabled:opacity-50 disabled:cursor-not-allowed aria-busy:cursor-progress [&_svg]:shrink-0",
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
    >
      {loading && (
        <svg
          className="motion-safe:animate-spin h-4 w-4"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
      )}
      {children}
    </button>
  );
}
