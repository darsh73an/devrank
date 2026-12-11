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
  return <Tag className={clsx("ui-card", className)}>{children}</Tag>;
}

export function CardHeader({ className, children }: CardHeaderProps) {
  return (
    <div
      className={clsx("panel-header border-b border-line px-4 py-3", className)}
    >
      {children}
    </div>
  );
}

export function CardContent({ className, children }: CardContentProps) {
  return <div className={clsx("panel-body p-4", className)}>{children}</div>;
}
