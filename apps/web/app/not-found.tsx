import Link from "next/link";
import { PublicNav } from "../components/nav/PublicNav";

export default function NotFound() {
  return (
    <>
      <PublicNav minimal />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-xl px-4 py-10 sm:px-6"
      >
        <section className="ui-card page-heading space-y-4 p-5">
          <h1>Page not found</h1>
          <p>Check the address or return to the DevRank homepage.</p>
          <Link href="/" className="action action-secondary">
            Back to home
          </Link>
        </section>
      </main>
    </>
  );
}
