import { auth } from "@clerk/nextjs/server";
import { PublicNav } from "../../components/nav/PublicNav";
import { clerkConfigured } from "../../lib/auth-config";

export default async function ContactLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const signedIn = clerkConfigured && Boolean((await auth()).userId);
  return (
    <>
      <PublicNav signedIn={signedIn} />
      {children}
    </>
  );
}
