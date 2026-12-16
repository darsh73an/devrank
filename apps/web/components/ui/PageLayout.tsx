import clsx from "clsx";
import type { ComponentProps, ReactNode, Ref } from "react";

export function PageMain({ className, ...props }: ComponentProps<"main">) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={clsx("page-container", className)}
      {...props}
    />
  );
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  headingRef,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="page-heading page-header">
      {breadcrumbs}
      <div className="page-header-row">
        <div className="page-header-text">
          <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
            {title}
          </h1>
          {description && <div className="page-description">{description}</div>}
        </div>
        {actions && <Toolbar>{actions}</Toolbar>}
      </div>
    </header>
  );
}

export function SectionHeader({
  children,
  id,
}: {
  children: ReactNode;
  id?: string;
}) {
  return (
    <h2 className="section-heading" id={id}>
      {children}
    </h2>
  );
}

export function Toolbar({ className, ...props }: ComponentProps<"div">) {
  return <div className={clsx("page-toolbar", className)} {...props} />;
}
