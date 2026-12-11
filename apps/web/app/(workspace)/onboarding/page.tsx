import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PublicNav } from "../../../components/nav/PublicNav";
import { getAccount, workspacePath } from "../../../lib/session";
import { RoleForm } from "./RoleForm";

export const metadata: Metadata = { title: "Choose your role" };

export default async function OnboardingPage() {
  const account = await getAccount();
  if (account.onboardingComplete || account.role !== "candidate") {
    redirect(
      account.onboardingComplete ? workspacePath(account) : "/workspace",
    );
  }
  return (
    <>
      <PublicNav signedIn />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-2xl space-y-5 px-4 py-8 sm:px-6 sm:py-12"
      >
        <header className="page-heading">
          <h1>Choose your role</h1>
          <p>Select the workspace you want to set up.</p>
        </header>
        <RoleForm />
      </main>
    </>
  );
}
