import { clerkConfigured } from "../../lib/auth-config";
import { PublicNavBar, SessionNavBar } from "./PublicNavBar";

export function PublicNav({
  signedIn,
  variant = "full",
}: {
  signedIn?: boolean;
  variant?: "full" | "shared" | "minimal";
}) {
  if (variant === "minimal" || !clerkConfigured)
    return <PublicNavBar variant={variant} signedIn={false} />;

  return <SessionNavBar variant={variant} initialSignedIn={signedIn} />;
}
