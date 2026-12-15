import Link from "../../components/nav/GuardedLink";
import { currentUser } from "@clerk/nextjs/server";
import { clerkConfigured } from "../../lib/auth-config";
import { PublicFooter } from "../../components/nav/PublicFooter";
import { ContactForm } from "./Form";
const faq = [
  [
    "What is DevRank?",
    "DevRank assesses developers using linked coding profiles and repository evidence.",
  ],
  [
    "How is my DevRank score calculated?",
    <>
      DevRank combines observed scoring components using role-specific weights.
      See the <Link href="/methodology">scoring methodology</Link> for details.
    </>,
  ],
  [
    "Why is my platform verification failing?",
    "Check your handle and follow the ownership instructions for that platform. If the check still fails, include the platform and error message in a request.",
  ],
  [
    "How can I refresh my evaluation?",
    <>
      Open your <Link href="/candidate/dashboard">developer dashboard</Link> and
      check the collection controls. Availability depends on your account and
      collection cooldown.
    </>,
  ],
  [
    "How can I become a recruiter?",
    <>
      Sign in and complete the{" "}
      <Link href="/become-a-recruiter">recruiter application</Link>.
    </>,
  ],
  [
    "How does recruiter approval work?",
    "An administrator reviews your application. Approved applicants complete the invitation workflow to access recruiting tools.",
  ],
  [
    "Who can access my developer information?",
    <>
      Recruiter access depends on the information you consent to share. Review
      your settings in your{" "}
      <Link href="/settings/privacy">account settings</Link>.
    </>,
  ],
  [
    "How can I report incorrect evaluation results?",
    "Choose Developer evaluation and scoring. Identify the affected evaluation, expected result and relevant evidence.",
  ],
  [
    "How can I request deletion of my data?",
    "Choose Privacy and data requests and describe the data you want deleted.",
  ],
  [
    "How can I track my support request?",
    <>
      Requests submitted while signed in appear in{" "}
      <Link href="/contact/tickets">My Support Tickets</Link>. Guest submissions
      have no online tracking.
    </>,
  ],
];
export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const [user, { topic }] = await Promise.all([
    clerkConfigured ? currentUser() : null,
    searchParams,
  ]);
  const privacyRequest =
    topic === "privacy" || (topic === "account-deletion" && Boolean(user));
  return (
    <>
      <main
        id="main-content"
        className="site-container py-8 space-y-5 page-heading"
      >
        <header>
          <h1>How can we help you?</h1>
          <p>
            Contact the DevRank team about your account, evaluations or
            recruiting tools.
          </p>
          <Link className="nav-link" href="/contact/tickets">
            My Support Tickets
          </Link>
        </header>
        <ContactForm
          signedIn={!!user}
          privacyRequest={privacyRequest}
          subject={
            topic === "account-deletion" && user
              ? "Account deletion request"
              : undefined
          }
          name={[user?.firstName, user?.lastName].filter(Boolean).join(" ")}
          email={
            user?.primaryEmailAddress?.verification?.status === "verified"
              ? user.primaryEmailAddress.emailAddress
              : ""
          }
        />
        <section className="ui-card p-5">
          <h2>Frequently asked questions</h2>
          {faq.map(([q, a]) => (
            <details key={String(q)} className="border-b border-line py-3">
              <summary className="cursor-pointer font-medium">{q}</summary>
              <p className="pt-2">{a}</p>
            </details>
          ))}
        </section>
        <p>
          For public technical feedback, visit the{" "}
          <a
            className="underline"
            href="https://github.com/darsh73an/devrank/issues"
          >
            GitHub issue tracker
          </a>
          . Keep personal details in your private support request.
        </p>
      </main>
      <PublicFooter />
    </>
  );
}
