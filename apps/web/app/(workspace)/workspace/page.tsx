import { redirect } from "next/navigation";
import { PublicNav } from "../../../components/nav/PublicNav";
import { Alert } from "../../../components/ui";
import { getAccount, workspacePath } from "../../../lib/session";

export default async function WorkspacePage() {
  const account = await getAccount();
  const destination = workspacePath(account);
  if (destination !== "/workspace") redirect(destination);
  return (
    <>
      <PublicNav signedIn />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-2xl space-y-4 px-4 py-8"
      >
        <header className="page-heading">
          <h1>Workspace access</h1>
        </header>
        <Alert variant="warning">
          {account.role === "admin"
            ? "This account has administrative access through the DevRank API."
            : "Your workspace is unavailable. Contact the account administrator for help."}
        </Alert>
      </main>
    </>
  );
}
