"use client";

import Link from "next/link";
import { useState } from "react";
import {
  DEVELOPER_ROLE_METADATA,
  DeveloperRoleSchema,
  type DeveloperRole,
} from "@devrank/contracts";
import { Icon } from "./ui/Icon";

export function RoleWeights() {
  const [role, setRole] = useState<DeveloperRole>("sde");
  const { primaryEvaluationFocus } = DEVELOPER_ROLE_METADATA[role];
  const components = Array.from(
    primaryEvaluationFocus.matchAll(/([^,]+?)\s*\((\d+)%\)/g),
  );
  return (
    <section className="weights-panel" aria-labelledby="weights-heading">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="weights-heading" className="flex items-center gap-2 text-sm">
          <Icon name="sliders" />
          Role weights
        </h2>
        <select
          className="weights-select"
          aria-label="Preview role weights"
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
      </header>
      <div className="weights-body">
        <p className="weights-caption">Default assessment model</p>
        <h3 className="mb-4 mt-1 text-xl">
          {DEVELOPER_ROLE_METADATA[role].label}
        </h3>
        {components.length ? (
          <ul className="weight-rows">
            {components.map(([, label, weight]) => (
              <li key={label}>
                <span>{label.trim()}</span>
                <span aria-hidden="true" className="weight-track">
                  <i style={{ width: weight + "%" }} />
                </span>
                <b>{weight}%</b>
              </li>
            ))}
          </ul>
        ) : (
          <p>{primaryEvaluationFocus}</p>
        )}
      </div>
      <Link
        prefetch={false}
        href="/methodology#role-weights"
        className="weights-footer"
      >
        How scores are calculated <Icon name="arrow" />
      </Link>
    </section>
  );
}
