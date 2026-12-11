"use client";

import Link from "next/link";
import { Alert, Button } from "../components/ui";

export default function ErrorPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-xl px-4 py-8"
    >
      <section className="ui-card page-heading space-y-4 p-5">
        <h1>Page unavailable</h1>
        <Alert variant="error">
          DevRank could not load this page. Try again in a moment.
        </Alert>
        <div className="flex items-center gap-4">
          <Button onClick={() => window.location.reload()}>Try again</Button>
          <Link href="/" className="text-sm font-medium text-accent">
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
