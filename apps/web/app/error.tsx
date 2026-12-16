"use client";

import Link from "next/link";
import { Button } from "../components/ui";
import { PageHeader, PageMain } from "../components/ui/PageLayout";

export default function ErrorPage() {
  return (
    <PageMain className="max-w-xl">
      <section className="ui-card space-y-4 p-4 sm:p-5" role="alert">
        <PageHeader
          title="Page unavailable"
          description="DevRank could not load this page. Try again in a moment."
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => window.location.reload()}>Try again</Button>
          <Link href="/" className="action action-secondary">
            Back to home
          </Link>
        </div>
      </section>
    </PageMain>
  );
}
