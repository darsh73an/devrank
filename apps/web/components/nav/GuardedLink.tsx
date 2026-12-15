"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { allowNavigation } from "../../lib/unsaved";

export default function GuardedLink(props: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        const href = props.href;
        if (typeof href === "string") {
          const url = new URL(href, window.location.href);
          if (
            url.pathname === location.pathname &&
            url.search === location.search &&
            url.hash
          )
            return props.onNavigate?.(event);
        }
        if (!allowNavigation()) event.preventDefault();
        else props.onNavigate?.(event);
      }}
    />
  );
}
