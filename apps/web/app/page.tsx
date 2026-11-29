import React from "react";
import Link from "next/link";
import { PublicNav } from "../components/nav/PublicNav";

const ROLES = [
  {
    key: "SDE",
    label: "Software Development Engineer",
    description:
      "Algorithmic problem-solving, project depth, testing & Docker, and consistent GitHub activity.",
    weights: "Coding Profile (40%) · Project Depth (25%) · Testing & Docker (20%) · GitHub Activity (15%)",
  },
  {
    key: "Frontend",
    label: "Frontend Developer",
    description:
      "UI framework repositories, live deployed web apps, project architecture, and coding fundamentals.",
    weights: "Framework Repos (25%) · Deployed UI (25%) · Project Depth (20%) · GitHub Activity (15%) · Coding Profile (15%)",
  },
  {
    key: "Backend",
    label: "Backend Developer",
    description:
      "API service design, database schemas, testing and Docker setup, project depth, and coding fundamentals.",
    weights: "API Projects (25%) · Project Depth (15%) · Database Evidence (15%) · Testing & Docker (15%) · GitHub Activity (15%) · Coding Profile (15%)",
  },
  {
    key: "Full Stack",
    label: "Full Stack Developer",
    description:
      "End-to-end evaluation across frontend frameworks, API design, deployed projects, and database evidence.",
    weights: "Framework Repos (20%) · API Projects (20%) · Deployed Projects (15%) · Project Depth (15%) · Database Evidence (10%) · Testing & Docker (10%) · Coding Profile (10%)",
  },
];

const FEATURES = [
  {
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    title: "Deterministic Scoring",
    description:
      "Role-specific scores are computed by a database-driven engine, not AI. AI explains evidence — it never assigns scores.",
  },
  {
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
      </svg>
    ),
    title: "Privacy-First",
    description:
      "Recruiter discovery, outreach, and contact sharing each require their own explicit consent. Any permission can be revoked at any time.",
  },
  {
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    title: "Verified Evidence",
    description:
      "GitHub OAuth and bio-token challenges confirm account ownership. Deployment URLs are verified against live endpoints with SSRF protection.",
  },
  {
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    title: "Recruiter Tools",
    description:
      "Role-specific job postings, blind-review candidate discovery, side-by-side comparison, and interview stage tracking.",
  },
];

export default function HomePage() {
  return (
    <>
      <PublicNav />
      <main id="main-content">
        {/* Hero */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center rounded-full border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950 px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-300">
              Developer Assessment Platform
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold text-slate-900 dark:text-white leading-tight">
              Evaluate developer skills.{" "}
              <span className="text-blue-600 dark:text-blue-400">
                Discover talent.
              </span>
            </h1>
            <p className="mt-5 text-lg text-slate-600 dark:text-slate-400 leading-relaxed">
              DevRank assesses developers across four role targets using
              verified coding profiles, GitHub evidence, and repository
              signals — with deterministic scores and optional AI-powered
              explanations.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/sign-up"
                className="inline-flex items-center rounded-md px-5 py-2.5 text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                Get started free
              </Link>
              <Link
                href="/sign-in"
                className="inline-flex items-center rounded-md px-5 py-2.5 text-sm font-medium border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>

        {/* Roles */}
        <section
          aria-labelledby="roles-heading"
          className="border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 py-16"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-10">
              <h2
                id="roles-heading"
                className="text-2xl font-bold text-slate-900 dark:text-white"
              >
                Four developer role targets
              </h2>
              <p className="mt-2 text-slate-600 dark:text-slate-400 text-sm">
                Each role uses a distinct scoring profile designed for how
                that type of engineer demonstrates skill.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ROLES.map((role) => (
                <div
                  key={role.key}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5"
                >
                  <div className="mb-3 inline-flex items-center rounded px-2 py-0.5 text-xs font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    {role.key}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                    {role.label}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mb-3 leading-relaxed">
                    {role.description}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-500 leading-relaxed">
                    {role.weights}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section
          aria-labelledby="features-heading"
          className="py-16"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2
              id="features-heading"
              className="text-2xl font-bold text-slate-900 dark:text-white mb-10"
            >
              Built for trust and accuracy
            </h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <div key={f.title} className="flex flex-col gap-3">
                  <div className="text-blue-600 dark:text-blue-400">
                    {f.icon}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {f.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {f.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-slate-200 dark:border-slate-700 py-8">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              © {new Date().getFullYear()} DevRank. Developer evaluation
              platform.
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              AI explains evidence. Scores are always deterministic.
            </p>
          </div>
        </footer>
      </main>
    </>
  );
}
