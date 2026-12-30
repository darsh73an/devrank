"use client";

import { useState } from "react";
import {
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  type DeveloperRole,
} from "@devrank/contracts";
import Link from "./nav/GuardedLink";
import { roleWeights } from "./RoleWeights";
import { Icon } from "./ui/Icon";

export function WeightPreview() {
  const [role, setRole] = useState<DeveloperRole>("sde");
  const weights = roleWeights(role);
  let offset = 0;
  const segments = weights.map(({ label, weight }, index) => {
    const start = offset;
    offset += weight;
    const intensity = 100 - index * (65 / (weights.length - 1));
    const color = `color-mix(in srgb, var(--color-brand) ${intensity}%, var(--color-bg-subtle))`;
    return {
      label,
      weight,
      color,
      arc: `${color} ${start}% ${offset - 0.7}%, var(--color-bg-subtle) ${offset - 0.7}% ${offset}%`,
    };
  });

  return (
    <section className="ui-card weight-preview" aria-labelledby="weight-title">
      <header>
        <div className="flex items-center gap-2">
          <span className="icon-tile">
            <Icon name="chart" />
          </span>
          <h2 id="weight-title" className="text-lg tracking-tight">
            Scoring breakdown
          </h2>
        </div>
        <select
          className="form-control"
          value={role}
          aria-label="Preview evaluation role"
          onChange={(event) =>
            setRole(DeveloperRoleSchema.parse(event.target.value))
          }
        >
          {DeveloperRoleSchema.options.map((key) => (
            <option value={key} key={key}>
              {DEVELOPER_ROLE_METADATA[key].shortLabel}
            </option>
          ))}
        </select>
      </header>
      <div className="weight-figure" aria-live="polite">
        <div
          className="weight-wheel"
          aria-hidden="true"
          style={{
            background: `conic-gradient(${segments.map((segment) => segment.arc).join(",")})`,
          }}
        >
          <span>{DEVELOPER_ROLE_METADATA[role].shortLabel}</span>
        </div>
        <ul
          className="weight-legend"
          aria-label={DEVELOPER_ROLE_METADATA[role].label + " default weights"}
        >
          {segments.map(({ label, weight, color }) => (
            <li key={label}>
              <i aria-hidden="true" style={{ background: color }} />
              {label}
              <strong>{weight}%</strong>
            </li>
          ))}
        </ul>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-foreground-muted">
        Default role weights
        <Link
          href="/methodology"
          className="inline-flex items-center gap-1 font-semibold text-accent"
        >
          View methodology <Icon name="arrow" />
        </Link>
      </footer>
    </section>
  );
}
