import Link from "next/link";
import { PublicNav } from "../components/nav/PublicNav";
import { PageHeader, PageMain } from "../components/ui/PageLayout";

export default function NotFound() {
  return (
    <>
      <PublicNav variant="minimal" />
      <PageMain className="max-w-xl">
        <section className="ui-card space-y-4 p-4 sm:p-5">
          <PageHeader
            title="Page not found"
            description="Check the page address or return to the DevRank homepage."
          />
          <Link href="/" className="action action-primary">
            Back to home
          </Link>
        </section>
      </PageMain>
    </>
  );
}
