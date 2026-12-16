import Link from "../../components/nav/GuardedLink";
import { currentUser } from "@clerk/nextjs/server";
import { clerkConfigured } from "../../lib/auth-config";
import { PublicFooter } from "../../components/nav/PublicFooter";
import { ContactForm } from "./Form";
import { PageHeader, SectionHeader } from "../../components/ui/PageLayout";
import { Icon } from "../../components/ui/Icon";

export const metadata = { title: "Contact and support" };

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
const faqGroups = [
  { title: "Evaluations and platforms", indexes: [0, 1, 2, 3, 7] },
  { title: "Recruiting", indexes: [4, 5] },
  { title: "Privacy and ticket tracking", indexes: [6, 8, 9] },
] as const;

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
        tabIndex={-1}
        className="site-container space-y-5 py-7 sm:py-10"
      >
        <PageHeader
          title="Contact and support"
          description="Get help with your account, an evaluation or recruiting."
          actions={
            <Link className="action action-secondary" href="/contact/tickets">
              <Icon name="inbox" /> My Support Tickets
            </Link>
          }
        />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
            <aside className="rounded-lg border border-line bg-surface-muted p-4 text-sm">
              {user ? (
                <p>
                  Track responses and reply from{" "}
                  <Link
                    className="font-semibold text-accent underline"
                    href="/contact/tickets"
                  >
                    My Support Tickets
                  </Link>
                  .
                </p>
              ) : (
                <p>
                  Guest requests are private and have no online tracking.{" "}
                  <Link
                    className="font-semibold text-accent underline"
                    href="/sign-in?redirect_url=%2Fcontact"
                  >
                    Sign in
                  </Link>{" "}
                  before submitting to follow the conversation.
                </p>
              )}
            </aside>
            <ContactForm
              key={topic ?? ""}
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
          </div>
          <aside className="min-w-0 space-y-4" aria-labelledby="contact-faq">
            <section className="ui-card space-y-4 p-4 sm:p-5">
              <SectionHeader id="contact-faq">
                Frequently asked questions
              </SectionHeader>
              {faqGroups.map(({ title, indexes }) => (
                <section key={title}>
                  <h3 className="mb-1 text-sm">{title}</h3>
                  {indexes.map((index) => {
                    const [question, answer] = faq[index];
                    return (
                      <details
                        key={String(question)}
                        className="border-t border-line text-sm"
                      >
                        <summary className="cursor-pointer py-2.5 font-medium text-foreground">
                          {question}
                        </summary>
                        <p className="pb-3 text-foreground-muted [&_a]:text-accent [&_a]:underline">
                          {answer}
                        </p>
                      </details>
                    );
                  })}
                </section>
              ))}
            </section>
            <p className="px-1 text-sm text-foreground-muted">
              For public technical feedback, use the{" "}
              <a
                className="text-accent underline"
                href="https://github.com/darsh73an/devrank/issues"
              >
                GitHub issue tracker
              </a>
              . Keep personal details in a private support request.
            </p>
          </aside>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
