"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";
type ResolvedTheme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme | null>(null);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");

  useEffect(() => {
    let stored;
    try {
      stored = localStorage.getItem("devrank-theme");
    } catch {
      /* System preference remains available. */
    }
    if (stored === "light" || stored === "dark" || stored === "system") {
      setThemeState(stored);
    } else setThemeState("system");
  }, []);

  useEffect(() => {
    if (theme === null) return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const resolved =
      theme === "system" ? (mediaQuery.matches ? "dark" : "light") : theme;
    setResolvedTheme(resolved);

    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(resolved);

    function onChange() {
      if (theme === "system") {
        const r = mediaQuery.matches ? "dark" : "light";
        setResolvedTheme(r);
        root.classList.remove("light", "dark");
        root.classList.add(r);
      }
    }

    mediaQuery.addEventListener("change", onChange);
    return () => mediaQuery.removeEventListener("change", onChange);
  }, [theme]);

  function setTheme(next: Theme) {
    setThemeState(next);
    try {
      localStorage.setItem("devrank-theme", next);
    } catch {
      /* In-memory preference only. */
    }
  }

  return (
    <ThemeContext.Provider
      value={{ theme: theme ?? "system", resolvedTheme, setTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
