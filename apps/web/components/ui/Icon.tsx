import type { ComponentProps } from "react";

const paths = {
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  "panel-collapse": "M3 4h18v16H3zM9 4v16m7-11-3 3 3 3",
  "panel-expand": "M3 4h18v16H3zM9 4v16m4-11 3 3-3 3",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-11v6m0-10v1",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-16v6l4 2",
  alert: "m12 3 10 17H2L12 3Zm0 6v5m0 2v1",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  briefcase:
    "M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 11a18 18 0 0 0 18 0M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z",
  chart: "M4 19h16M7 15v-4m5 4V5m5 10V8",
  check: "m5 12 4 4L19 6",
  chevron: "m9 6 6 6-6 6",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18",
  dashboard: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  external: "M13 4h7v7m0-7-9 9m6 0v6H5V7h6",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z",
  pencil: "m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4",
  trash: "M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14M10 10v6m4-6v6",
  pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  monitor: "M3 4h18v13H3zM12 17v4m-4 0h8",
  moon: "M21 13.2A9 9 0 1 1 10.8 3a7 7 0 0 0 10.2 10.2Z",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5m-3 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  plus: "M12 5v14M5 12h14",
  file: "M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6",
  git: "M6 7v10m0-3c0-3 12-1 12-7M8 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM8 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  inbox: "M4 4h16l2 10v6H2v-6zM2 14h6l2 3h4l2-3h6",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  pipeline: "M4 5h16M4 12h11M4 19h6m7-2 2 2 3-4",
  search: "m15 15 5 5m-3-10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  shield:
    "m12 22-2.5-1.5C6 18.4 4 15.5 4 12V5l8-3 8 3v7c0 3.5-2 6.4-5.5 8.5zM9 12l2 2 4-4",
  sliders: "M4 7h6m4 0h6M4 17h10m4 0h2M12 4v6m4 4v6",
  spark: "M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z",
  user: "M20 21a8 8 0 0 0-16 0m12-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
} as const;

export type IconName = keyof typeof paths;

export function Icon({
  name,
  ...props
}: ComponentProps<"svg"> & { name: IconName }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  );
}
