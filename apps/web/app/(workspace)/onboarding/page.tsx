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
        className="mx-auto max-w-md px-4 py-10 sm:px-6"
      >
        <h1 className="mb-4 text-2xl">Choose your role</h1>
        <RoleForm />
      </main>
    </>
  );
}
