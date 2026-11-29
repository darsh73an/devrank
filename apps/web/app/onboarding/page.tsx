"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { selectRole } from "../../lib/api";
import { Alert } from "../../components/ui/Alert";

export default function OnboardingPage() {
  const { getToken } = useAuth();
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<
    "candidate" | "recruiter" | null
  >(null);
  const [invitationToken, setInvitationToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRole) return;

    setError(null);
    startTransition(async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Not authenticated");
        await selectRole(
          token,
          selectedRole,
          invitationToken.trim() || undefined,
        );
        router.push(
          selectedRole === "candidate"
            ? "/candidate/dashboard"
            : "/recruiter/dashboard",
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to complete setup",
        );
      }
    });
  }

  return (
    <main
      id="main-content"
      className="min-h-screen flex flex-col items-center justify-center px-4 bg-slate-50 dark:bg-slate-900"
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <a
            href="/"
            className="text-xl font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
          >
            DevRank
          </a>
          <h1 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
            Choose your role
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            This determines your experience on DevRank.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="error" dismissible>
              {error}
            </Alert>
          )}

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setSelectedRole("candidate")}
              className={`w-full text-left rounded-lg border-2 p-4 transition-colors ${
                selectedRole === "candidate"
                  ? "border-blue-600 bg-blue-50 dark:bg-blue-950 dark:border-blue-500"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600"
              }`}
              aria-pressed={selectedRole === "candidate"}
            >
              <div className="font-medium text-slate-900 dark:text-white text-sm">
                Developer / Candidate
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Build your developer profile and get evaluated for roles.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedRole("recruiter")}
              className={`w-full text-left rounded-lg border-2 p-4 transition-colors ${
                selectedRole === "recruiter"
                  ? "border-blue-600 bg-blue-50 dark:bg-blue-950 dark:border-blue-500"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600"
              }`}
              aria-pressed={selectedRole === "recruiter"}
            >
              <div className="font-medium text-slate-900 dark:text-white text-sm">
                Recruiter / Hiring Manager
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Post jobs, discover developers, and manage your pipeline.
                Requires an invitation.
              </div>
            </button>
          </div>

          {selectedRole === "recruiter" && (
            <div>
              <label
                htmlFor="invitationToken"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Invitation token <span className="text-red-500">*</span>
              </label>
              <input
                id="invitationToken"
                type="text"
                value={invitationToken}
                onChange={(e) => setInvitationToken(e.target.value)}
                placeholder="Enter your invitation token"
                required
                className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={!selectedRole || isPending}
            className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isPending ? "Setting up…" : "Continue"}
          </button>
        </form>
      </div>
    </main>
  );
}
