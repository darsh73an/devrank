"use client";

import Link from "next/link";
import { Alert, Button } from "../components/ui";

export default function ErrorPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-xl space-y-4 px-4 py-8"
    >
      <h1 className="text-2xl">Page unavailable</h1>
      <Alert variant="error">
        DevRank could not load this page. Try again in a moment.
      </Alert>
      <div className="flex items-center gap-4">
        <Button onClick={() => window.location.reload()}>Try again</Button>
        <Link
          href="/"
          className="text-sm font-medium text-blue-700 dark:text-blue-300"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
