"use client";
import { Icon } from "../ui/Icon";
import { Tooltip } from "../ui/Tooltip";

import React from "react";
import { useTheme } from "../../lib/theme";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Tooltip
      focusable={false}
      text={
        resolvedTheme === "dark"
          ? "Switch to light theme"
          : "Switch to dark theme"
      }
    >
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        aria-label={
          resolvedTheme === "dark"
            ? "Switch to light theme"
            : "Switch to dark theme"
        }
        className="nav-icon"
      >
        <Icon name={resolvedTheme === "dark" ? "sun" : "moon"} />
      </button>
    </Tooltip>
  );
}
