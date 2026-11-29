import React from "react";
import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function SignInPage() {
  return (
    <main
      id="main-content"
      className="min-h-screen flex flex-col items-center justify-center px-4 bg-slate-50 dark:bg-slate-900"
    >
      <div className="mb-8 text-center">
        <a
          href="/"
          className="text-xl font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
        >
          DevRank
        </a>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Developer evaluation and recruitment
        </p>
      </div>
      <SignIn />
    </main>
  );
}
