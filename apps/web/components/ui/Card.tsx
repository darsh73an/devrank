import React from "react";
import { clsx } from "clsx";

interface CardProps {
  className?: string;
  children: React.ReactNode;
  as?: React.ElementType;
}

interface CardHeaderProps {
  className?: string;
  children: React.ReactNode;
}

interface CardContentProps {
  className?: string;
  children: React.ReactNode;
}

export function Card({ className, children, as: Tag = "div" }: CardProps) {
  return (
    <Tag
      className={clsx(
        "rounded-lg border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({ className, children }: CardHeaderProps) {
  return (
    <div
      className={clsx(
        "px-6 py-4 border-b border-slate-200 dark:border-slate-700",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardContent({ className, children }: CardContentProps) {
  return <div className={clsx("px-6 py-5", className)}>{children}</div>;
}
