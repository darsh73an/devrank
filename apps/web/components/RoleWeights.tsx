"use client";

import { useState } from "react";
import {
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  type DeveloperRole,
} from "@devrank/contracts";

export function roleWeights(role: DeveloperRole) {
  return Array.from(
    DEVELOPER_ROLE_METADATA[role].primaryEvaluationFocus.matchAll(
      /([^,]+?)\s*\((\d+)%\)/g,
    ),
    ([, label, weight]) => ({ label: label.trim(), weight: Number(weight) }),
  );
}

export function RoleWeights() {
  const [role, setRole] = useState<DeveloperRole>("sde");
  const { label, description } = DEVELOPER_ROLE_METADATA[role];
  return (
    <div className="space-y-4">
      <label className="block font-medium text-foreground">
        Evaluation role
        <select
          className="form-control mt-1 sm:ml-3 sm:mt-0 sm:w-auto"
          value={role}
          onChange={(event) =>
            setRole(DeveloperRoleSchema.parse(event.target.value))
          }
        >
          {DeveloperRoleSchema.options.map((key) => (
            <option key={key} value={key}>
              {DEVELOPER_ROLE_METADATA[key].shortLabel}
            </option>
          ))}
        </select>
      </label>
      <div aria-live="polite">
        <h3 className="text-base text-foreground">{label}</h3>
        <p className="mb-3 mt-1">{description}</p>
        <ul aria-label="Default scoring weights" className="weight-rows">
          {roleWeights(role).map(({ label, weight }) => (
            <li key={label}>
              <span>{label}</span>
              <span
                aria-hidden="true"
                className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
              >
                <span
                  className="block h-full bg-accent"
                  style={{ width: weight + "%" }}
                />
              </span>
              <strong className="text-right tabular-nums text-foreground">
                {weight}%
              </strong>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
