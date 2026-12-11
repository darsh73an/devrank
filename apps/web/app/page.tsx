import { auth } from "@clerk/nextjs/server";
import { clerkConfigured } from "../lib/auth-config";
import React from "react";
import Link from "next/link";
import { PublicNav } from "../components/nav/PublicNav";

const ROLES = [
  {
    key: "SDE",
    label: "Software Development Engineer",
    description:
      "Algorithmic problem-solving, project depth, testing & Docker, and consistent GitHub activity.",
  },
  {
    key: "Frontend",
    label: "Frontend Developer",
    description:
      "UI framework repositories, live deployed web apps, project architecture, and coding fundamentals.",
  },
  {
    key: "Backend",
    label: "Backend Developer",
    description:
      "API service design, database schemas, testing and Docker setup, project depth, and coding fundamentals.",
  },
  {
    key: "Full Stack",
    label: "Full Stack Developer",
    description:
      "End-to-end evaluation across frontend frameworks, API design, deployed projects, and database evidence.",
  },
];

const FEATURES = [
  {
    icon: (
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
    title: "Deterministic Scoring",
    description:
      "A database-driven engine computes role-specific scores. Advisory AI feedback explains the evidence.",
  },
  {
    icon: (
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
        />
      </svg>
    ),
    title: "Privacy-First",
    description:
      "Recruiter discovery, outreach, and contact sharing each require their own explicit consent. Any permission can be revoked at any time.",
  },
  {
    icon: (
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
        />
      </svg>
    ),
    title: "Verified Evidence",
    description:
      "GitHub OAuth and supported platform challenges confirm account ownership. Live project checks help validate deployment evidence.",
  },
  {
    icon: (
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
        />
      </svg>
    ),
    title: "Recruiter Tools",
    description:
      "Role-specific job postings, blind-review candidate discovery, side-by-side comparison, and interview stage tracking.",
  },
];

export default async function HomePage() {
  const signedIn = clerkConfigured && Boolean((await auth()).userId);
  return (
    <>
      <PublicNav signedIn={signedIn} />
      <main id="main-content" tabIndex={-1}>
        {/* Hero */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
          <div className="max-w-2xl">
            <h1 className="text-4xl sm:text-5xl font-bold text-foreground leading-tight">
              Evaluate developer skills.{" "}
              <span className="text-accent">Discover talent.</span>
            </h1>
            <p className="mt-4 text-base text-foreground-muted leading-relaxed">
              DevRank assesses developers across four role targets using
              verified coding profiles, GitHub evidence, and repository signals
              — with deterministic scores and optional AI-powered explanations.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href={signedIn ? "/workspace" : "/sign-up"}
                className="inline-flex items-center rounded-md px-5 py-2.5 text-sm font-medium bg-accent text-accent-foreground hover:bg-accent-hover transition-colors"
              >
                {signedIn ? "Open workspace" : "Get started"}
              </Link>
              {!signedIn && (
                <Link
                  href="/sign-in"
                  className="inline-flex items-center rounded-md px-5 py-2.5 text-sm font-medium border border-control text-foreground hover:bg-surface-muted transition-colors"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Roles */}
        <section
          aria-labelledby="roles-heading"
          className="border-t border-line bg-surface-muted/35 py-10"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-5">
              <h2
                id="roles-heading"
                className="text-2xl font-bold text-foreground"
              >
                Four developer role targets
              </h2>
              <p className="mt-2 text-foreground-muted text-sm">
                Each role uses a distinct scoring profile based on the evidence
                relevant to that work.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ROLES.map((role) => (
                <div
                  key={role.key}
                  className="rounded-lg border border-line bg-surface p-4"
                >
                  <div className="mb-3 inline-flex items-center rounded px-2 py-0.5 text-xs font-mono font-semibold bg-surface-muted text-foreground-muted">
                    {role.key}
                  </div>
                  <h3 className="text-sm font-semibold text-foreground mb-2">
                    {role.label}
                  </h3>
                  <p className="text-xs text-foreground-muted mb-3 leading-relaxed">
                    {role.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section aria-labelledby="features-heading" className="py-10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2
              id="features-heading"
              className="text-2xl font-bold text-foreground mb-5"
            >
              Built for trust and accuracy
            </h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f) => (
                <div key={f.title} className="flex flex-col gap-3">
                  <div className="text-accent">{f.icon}</div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {f.title}
                  </h3>
                  <p className="text-sm text-foreground-muted leading-relaxed">
                    {f.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-line py-8">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-foreground-muted">
              © {new Date().getFullYear()} DevRank. Developer evaluation
              platform.
            </p>
            <Link
              href="/methodology"
              className="text-sm text-foreground-muted underline underline-offset-4 hover:text-accent-hover"
            >
              Scoring methodology and limitations
            </Link>
          </div>
        </footer>
      </main>
    </>
  );
}
