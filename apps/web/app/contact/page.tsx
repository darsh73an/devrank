import Link from "next/link";
import { PublicNav } from "../../components/nav/PublicNav";
export default function ContactPage() {
  return (
    <>
      <PublicNav />
      <main
        id="main-content"
        className="site-container py-10 space-y-5 page-heading"
      >
        <h1>Contact Us</h1>
        <section className="ui-card p-5 max-w-xl space-y-4">
          <h2>Platform questions</h2>
          <p>
            Report a product issue or ask a general question in the DevRank
            project tracker. Keep account details and invitation tokens private.
          </p>
          <a
            className="action action-secondary"
            href="https://github.com/darsh73an/devrank/issues"
          >
            Open project tracker
          </a>
          <p>
            For recruiting access,{" "}
            <Link href="/become-a-recruiter" className="underline">
              submit a recruiter application
            </Link>
            .
          </p>
        </section>
      </main>
    </>
  );
}
